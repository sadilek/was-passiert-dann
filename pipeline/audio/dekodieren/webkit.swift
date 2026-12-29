// Opens a page in WebKit (the engine of Safari) without a window and prints its text once `data-fertig` is set on <body>.
//   swift pipeline/audio/dekodieren/webkit.swift http://127.0.0.1:5173/pipeline/audio/dekodieren/
import Foundation
import WebKit

let app = NSApplication.shared
app.setActivationPolicy(.prohibited)
let view = WKWebView(frame: NSRect(x: 0, y: 0, width: 1024, height: 768))
view.load(URLRequest(url: URL(string: CommandLine.arguments[1])!))
let start = Date()
Timer.scheduledTimer(withTimeInterval: 1, repeats: true) { _ in
  view.evaluateJavaScript("[document.body?.dataset.fertig ?? '', document.getElementById('aus')?.textContent ?? '']") { r, e in
    let a = r as? [String] ?? ["", "\(String(describing: e))"]
    if a[0] == "1" || Date().timeIntervalSince(start) > 400 {
      print(a[1])
      exit(a[0] == "1" ? 0 : 1)
    }
  }
}
app.run()
