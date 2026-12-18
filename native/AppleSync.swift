import Foundation
import WebKit

// Only the bundled top-level planner can invoke these operations. The sign-in
// view has its own WKUserContentController and never receives a native bridge.
final class NoRedirect: NSObject, URLSessionTaskDelegate {
 func urlSession(_ session: URLSession, task: URLSessionTask, willPerformHTTPRedirection response: HTTPURLResponse, newRequest request: URLRequest, completionHandler: @escaping (URLRequest?) -> Void) { completionHandler(nil) }
}
@MainActor final class PlannerSync: NSObject, WKScriptMessageHandlerWithReply, WKNavigationDelegate {
 let base: URL
 let auth = WKWebView()
 let session: URLSession
 var show: ((WKWebView)->Void)?
 var hide: (()->Void)?
 var finish: ((Any?,String?)->Void)?
 init(_ base: URL) {
   self.base=base
   let config=URLSessionConfiguration.ephemeral
   config.httpShouldSetCookies=false
   config.httpCookieStorage=nil
   config.timeoutIntervalForRequest=20
   session=URLSession(configuration:config,delegate:NoRedirect(),delegateQueue:.main)
   super.init()
   auth.navigationDelegate=self
 }
 func attach(_ view: WKWebView) {
   view.configuration.userContentController.addScriptMessageHandler(self,contentWorld:.page,name:"plannerSync")
 }
 func close(_ success:Bool=false){
   let reply=finish;finish=nil
   auth.stopLoading();hide?();reply?(success,nil)
 }
 func webView(_ view:WKWebView,didFinish navigation:WKNavigation!){
   if let u=view.url,u.host==base.host,u.scheme=="https",u.path=="/",finish != nil {close(true)}
 }
 func webView(_ view:WKWebView,decidePolicyFor action:WKNavigationAction,decisionHandler:@escaping (WKNavigationActionPolicy)->Void){
   decisionHandler(action.request.url?.scheme=="https" ? .allow:.cancel)
 }
 func userContentController(_ controller:WKUserContentController,didReceive message:WKScriptMessage,replyHandler:@escaping(Any?,String?)->Void){
   let origin=message.frameInfo.securityOrigin
   guard message.frameInfo.isMainFrame,origin.host=="localhost",["capacitor","learninggoals"].contains(origin.protocol),
         let args=message.body as? [String:String],let op=args["op"] else {replyHandler(nil,"Untrusted caller");return}
   let store=auth.configuration.websiteDataStore.httpCookieStore
   if op=="login" {
     guard finish==nil else{replyHandler(false,nil);return}
     finish=replyHandler;show?(auth)
     auth.load(URLRequest(url:URL(string:"/signin-with-chatgpt?return_to=/",relativeTo:base)!))
     return
   }
   if op=="logout" {
     let data=auth.configuration.websiteDataStore
     data.removeData(ofTypes:WKWebsiteDataStore.allWebsiteDataTypes().subtracting([WKWebsiteDataTypeIndexedDBDatabases,WKWebsiteDataTypeLocalStorage]),modifiedSince:.distantPast){replyHandler(true,nil)}
     return
   }
   let query=args["query"] ?? ""
   guard op=="sync",query=="" || query=="?history" || query.range(of:"^\\?rev=[0-9]+$",options:.regularExpression) != nil else{replyHandler(nil,"Invalid request");return}
   let url=URL(string:"/lg/sync"+query,relativeTo:base)!.absoluteURL
   store.getAllCookies { [self] cookies in
     let scoped=cookies.filter{ cookie in
       let domain=cookie.domain.lowercased()
       let h=base.host ?? ""
       return (domain==h || (domain.hasPrefix(".") && (h.hasSuffix(domain) || h==String(domain.dropFirst())))) && url.path.hasPrefix(cookie.path) && (cookie.expiresDate ?? .distantFuture)>Date()
     }
     var req=URLRequest(url:url,cachePolicy:.reloadIgnoringLocalCacheData)
     req.allHTTPHeaderFields=HTTPCookie.requestHeaderFields(with:scoped)
     if let body=args["body"]{
       req.httpMethod="POST";req.httpBody=Data(body.utf8)
       req.setValue("https://"+base.host!,forHTTPHeaderField:"Origin")
       req.setValue("application/json",forHTTPHeaderField:"Content-Type")
       req.setValue("1",forHTTPHeaderField:"X-LG-Write")
     }
     session.dataTask(with:req){data,response,error in
       DispatchQueue.main.async {
         guard let http=response as? HTTPURLResponse,error==nil else{replyHandler(nil,"Network unavailable");return}
         guard http.mimeType=="application/json" || http.statusCode==204 else{replyHandler(["status":401,"text":""],nil);return}
         replyHandler(["status":http.statusCode,"text":String(data:data ?? Data(),encoding:.utf8) ?? ""],nil)
       }
     }.resume()
   }
 }
}
