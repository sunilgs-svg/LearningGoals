import WebKit
final class PlannerController: CAPBridgeViewController {
 private let sync = PlannerSync(URL(string:"__SITE__")!)
 private var sheet: UIViewController?
 override func capacitorDidLoad(){
   super.capacitorDidLoad()
   guard let view=webView else{return}
   sync.attach(view)
   sync.show={ [weak self] auth in
     guard let self=self else{return}
     let login=UIViewController()
     login.view=auth;login.title="Sign in to LearningGoals"
     login.navigationItem.leftBarButtonItem=UIBarButtonItem(barButtonSystemItem:.cancel,target:self,action:#selector(self.cancelLogin))
     let form=UINavigationController(rootViewController:login)
     form.isModalInPresentation=true
     self.sheet=form;self.present(form,animated:true)
   }
   sync.hide={ [weak self] in self?.sheet?.dismiss(animated:true);self?.sheet=nil }
 }
 @objc private func cancelLogin(){sync.close()}
}
