package app.learninggoals.planner;
import android.os.Bundle;
import android.app.Dialog;
import android.widget.*;
import android.webkit.*;
import android.net.Uri;
import android.view.ViewGroup.LayoutParams;
import com.getcapacitor.*;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.net.URL; import java.net.HttpURLConnection;
import java.io.*;
import java.nio.charset.StandardCharsets;
import java.util.concurrent.Executors;

public class MainActivity extends BridgeActivity {
 @Override public void onCreate(Bundle state){
   registerPlugin(PlannerSync.class);
   super.onCreate(state);
 }
 @CapacitorPlugin(name="PlannerSync")
 public static class PlannerSync extends Plugin {
   private static final String SITE="__SITE__";
   private final java.util.concurrent.ExecutorService worker=Executors.newSingleThreadExecutor();
   private Dialog login;
   @Override protected void handleOnDestroy(){worker.shutdownNow();if(login!=null)login.dismiss();}
   @PluginMethod public void call(PluginCall call){
     getActivity().runOnUiThread(()->{
       Uri page=Uri.parse(getBridge().getWebView().getUrl());
       if(!"https".equals(page.getScheme())||!"localhost".equals(page.getHost())){call.reject("Invalid origin");return;}
       switch(call.getString("op","")){
       case "login": signIn(call);break;
       case "logout": CookieManager.getInstance().removeAllCookies(ok->{CookieManager.getInstance().flush();call.resolve(new JSObject().put("ok",true));});break;
       case "sync":
         String q=call.getString("query","");
         if(!(q.isEmpty()||q.equals("?history")||q.matches("[?]rev=[0-9]+"))){call.reject("Invalid query");return;}
         String cookies=CookieManager.getInstance().getCookie(SITE+"/lg/sync");
         worker.execute(()->send(call,q,cookies));break;
       default: call.reject("Unknown operation");
       }
     });
   }
   private void signIn(PluginCall call){
     if(login!=null){call.reject("Already signing in");return;}
     Dialog dlg=new Dialog(getActivity(),android.R.style.Theme_DeviceDefault_Light_NoActionBar);
     login=dlg;
     LinearLayout box=new LinearLayout(getActivity());box.setOrientation(LinearLayout.VERTICAL);
     Button cancel=new Button(getActivity());cancel.setText("Cancel sign-in");cancel.setOnClickListener(v->dlg.cancel());box.addView(cancel);
     WebView auth=new WebView(getActivity());box.addView(auth,new LinearLayout.LayoutParams(LayoutParams.MATCH_PARENT,0,1));
     auth.getSettings().setJavaScriptEnabled(true);auth.getSettings().setDomStorageEnabled(true);
     auth.getSettings().setAllowFileAccess(false);auth.getSettings().setAllowContentAccess(false);
     auth.setWebViewClient(new WebViewClient(){
       @Override public boolean shouldOverrideUrlLoading(WebView w,WebResourceRequest r){return !"https".equals(r.getUrl().getScheme());}
       @Override public void onPageFinished(WebView w,String url){
         if(login==dlg && (url.equals(SITE+"/")||url.startsWith(SITE+"/?"))){
           CookieManager.getInstance().flush();dlg.dismiss();call.resolve(new JSObject().put("ok",true));
         }
       }
     });
     dlg.setOnCancelListener(d->call.resolve(new JSObject().put("ok",false)));
     dlg.setOnDismissListener(d->{login=null;auth.stopLoading();box.removeView(auth);auth.destroy();});
     dlg.setContentView(box);dlg.show();auth.loadUrl(SITE+"/signin-with-chatgpt?return_to=/");
   }
   private void send(PluginCall call,String query,String cookies){
     HttpURLConnection c=null;
     try{
       c=(HttpURLConnection)new URL(SITE+"/lg/sync"+query).openConnection();
       c.setInstanceFollowRedirects(false);c.setUseCaches(false);c.setConnectTimeout(15000);c.setReadTimeout(20000);
       if(cookies!=null)c.setRequestProperty("Cookie",cookies);
       String body=call.getString("body");
       if(body!=null){
         c.setRequestMethod("POST");c.setDoOutput(true);
         c.setRequestProperty("Content-Type","application/json");c.setRequestProperty("Origin",SITE);c.setRequestProperty("X-LG-Write","1");
         try(OutputStream out=c.getOutputStream()){out.write(body.getBytes(StandardCharsets.UTF_8));}
       }
       int status=c.getResponseCode();String text="";
       if(status>=300&&status<400)status=401;
       if(status==200){
         if(c.getContentType()==null||!c.getContentType().startsWith("application/json"))status=401;
         else try(InputStream in=c.getInputStream();ByteArrayOutputStream bytes=new ByteArrayOutputStream()){
           byte[] b=new byte[8192];int n;while((n=in.read(b))!=-1)bytes.write(b,0,n);text=bytes.toString("UTF-8");
         }
       }
       call.resolve(new JSObject().put("status",status).put("text",text));
     }catch(Exception e){call.reject("Network unavailable");}finally{if(c!=null)c.disconnect();}
   }
 }
}
