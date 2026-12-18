import Cocoa
import WebKit
final class Assets:NSObject,WKURLSchemeHandler{
 func webView(_ webView:WKWebView,start task:WKURLSchemeTask){
 guard let u=task.request.url,u.host=="localhost",let dir=Bundle.main.resourceURL?.appendingPathComponent("planner") else{task.didFailWithError(URLError(.badURL));return}
 let file=dir.appendingPathComponent(u.path=="/" ? "index.html":u.path).standardizedFileURL
 guard file.path.hasPrefix(dir.path+"/"),let data=try? Data(contentsOf:file) else{task.didFailWithError(URLError(.fileDoesNotExist));return}
 let mime=["js":"application/javascript","css":"text/css","html":"text/html","png":"image/png","webmanifest":"application/manifest+json"][file.pathExtension] ?? "application/octet-stream"
 task.didReceive(URLResponse(url:u,mimeType:mime,expectedContentLength:data.count,textEncodingName:nil));task.didReceive(data);task.didFinish()
 }
 func webView(_ webView:WKWebView,stop task:WKURLSchemeTask){}
}
@MainActor class Planner: NSObject, NSApplicationDelegate, WKUIDelegate, WKNavigationDelegate {
 let sync=PlannerSync(home)
 let web:WKWebView={
 let config=WKWebViewConfiguration()
 config.setURLSchemeHandler(Assets(),forURLScheme:"learninggoals")
 return WKWebView(frame:.zero,configuration:config)
 }()
 let sheet=NSWindow(contentRect:NSRect(x:0,y:0,width:540,height:640),styleMask:[.titled,.resizable],backing:.buffered,defer:false)
 let window = NSWindow(contentRect:NSRect(x:0,y:0,width:1120,height:760),styleMask:[.titled,.closable,.miniaturizable,.resizable],backing:.buffered,defer:false)
 func applicationDidFinishLaunching(_ note:Notification){
   let main=NSMenu()
   func menu(_ name:String,_ entries:[(String,Selector,String)]) {
     let m=NSMenu(title:name);let item=NSMenuItem();main.addItem(item);item.submenu=m
     for (label,action,key) in entries {m.addItem(withTitle:label,action:action,keyEquivalent:key)}
   }
   menu("LearningGoals",[("Open planner",#selector(openPlanner),"r"),("Cancel sign-in",#selector(cancelLogin),"."),("Quit LearningGoals",#selector(NSApplication.terminate(_:)),"q")])
   menu("Edit",[("Undo",Selector(("undo:")),"z"),("Cut",Selector(("cut:")),"x"),("Copy",Selector(("copy:")),"c"),("Paste",Selector(("paste:")),"v"),("Select All",Selector(("selectAll:")),"a")])
   NSApp.mainMenu=main
   window.title="LearningGoals";window.contentView=web;window.center();window.makeKeyAndOrderFront(nil)
   sync.attach(web)
   sync.show={ [weak self] auth in
     guard let self=self else{return}
     self.sheet.title="LearningGoals • Sign in"
     let stack=NSStackView(views:[NSButton(title:"Cancel sign-in",target:self,action:#selector(self.cancelLogin)),auth])
     stack.orientation = .vertical
     stack.alignment = .leading
     stack.frame=NSRect(x:0,y:0,width:540,height:640)
     self.sheet.contentView=stack
     auth.widthAnchor.constraint(equalTo:stack.widthAnchor).isActive=true
     self.window.beginSheet(self.sheet)
   }
   sync.hide={ [weak self] in if let self=self {self.window.endSheet(self.sheet)} }
   web.uiDelegate=self;web.navigationDelegate=self;openPlanner();NSApp.activate(ignoringOtherApps:true)
 }
 @objc func openPlanner(){web.load(URLRequest(url:URL(string:"learninggoals://localhost/")!))}
 @objc func cancelLogin(){sync.close()}
 func applicationShouldTerminateAfterLastWindowClosed(_ sender:NSApplication)->Bool {true}
 func webView(_ webView:WKWebView,createWebViewWith configuration:WKWebViewConfiguration,for action:WKNavigationAction,windowFeatures:WKWindowFeatures)->WKWebView?{
 if let u=action.request.url,u.scheme=="https"{NSWorkspace.shared.open(u)};return nil
 }
 func webView(_ w:WKWebView,runJavaScriptConfirmPanelWithMessage message:String,initiatedByFrame frame:WKFrameInfo,completionHandler:@escaping(Bool)->Void){let a=NSAlert();a.messageText=message;a.addButton(withTitle:"Confirm");a.addButton(withTitle:"Cancel");completionHandler(a.runModal() == .alertFirstButtonReturn)}
 func webView(_ w:WKWebView,runJavaScriptAlertPanelWithMessage message:String,initiatedByFrame frame:WKFrameInfo,completionHandler:@escaping()->Void){let a=NSAlert();a.messageText=message;a.runModal();completionHandler()}
 func webView(_ w:WKWebView,didFailProvisionalNavigation navigation:WKNavigation!,withError error:Error){if (error as NSError).code == NSURLErrorCancelled{return};let a=NSAlert();a.messageText="Could not open LearningGoals";a.informativeText=error.localizedDescription;a.addButton(withTitle:"Retry");a.addButton(withTitle:"Cancel");if a.runModal() == .alertFirstButtonReturn{openPlanner()}}
}
MainActor.assumeIsolated {
let app=NSApplication.shared
let planner=Planner()
app.delegate=planner
app.setActivationPolicy(.regular)
app.run()
}
