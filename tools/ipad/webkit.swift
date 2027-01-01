// The built game in the Mac's own WebKit, the engine that also runs on the iPad, with real WebGPU. The simulator has none:
// its graphics chip is of the family "Apple 2". No service worker here (WebKit gives that to Safari and installed apps only).
//
//   npx vite preview --outDir pipeline/cache/ipad/mac --port 5196 &
//   swift tools/ipad/webkit.swift 'http://127.0.0.1:5196/?geraet=tablet&messlauf=neu' .shots/ipad/webkit.png \
//     'document.documentElement.dataset.messlauf === "fertig"' 'localStorage.getItem("wpd.messlauf")'
//
// Opens a window behind all others that nobody sees or hears (transparent, muted, never in front, takes no clicks), waits
// until the third argument is true (600 s at most), saves a picture and prints the value of the fourth. Everything the page
// writes to the console as warning or error is printed as well. WPD_SICHTBAR=1 shows the window; the numbers are the same.
//
// For tools/ipad/speicher.ts, through the environment:
//   WPD_MESSUNG=<file>   the memory of WebKit's graphics process and of the page's process, every two milliseconds, as lines
//                        "s <ms> <bytes> <bytes of the page> <pid>"; a few times a second also how much of the first belongs
//                        to the driver of the graphics card and never changes: "t <ms> <bytes>"; a page that calls
//                        webkit.messageHandlers.phase.postMessage("name") gets a line "p <ms> <name>", and
//                        webkit.messageHandlers.verlust.postMessage("") ends the graphics process as iPadOS does, and
//                        webkit.messageHandlers.aufstellung.postMessage("name") adds "F <ms> <name>" and, as "f …", what it consists of
//                        (what the process of the page consists of if the name begins with "Seite")
//   WPD_AUFSTELLUNG=1    for every phase that ends also a list of what the memory consists of (/usr/bin/footprint)
//   WPD_SKRIPT=<file>    JavaScript that runs before the page does          WPD_FRIST=<seconds>  instead of 600
import AppKit
import Darwin
import WebKit

let args = CommandLine.arguments
guard args.count >= 5, let url = URL(string: args[1]) else { fatalError("webkit.swift <url> <picture.png> <done?> <value>") }

final class Ohr: NSObject, WKScriptMessageHandler, WKNavigationDelegate {
  func userContentController(_: WKUserContentController, didReceive m: WKScriptMessage) { print("[seite] \(m.body)") }
  func webViewWebContentProcessDidTerminate(_: WKWebView) { print("[seite] WebKit hat die Seite weggeworfen") }
}

/// The number that iPadOS compares with its limit: "phys_footprint".
func belegt(_ pid: pid_t) -> UInt64 {
  var info = rusage_info_v4()
  let r = withUnsafeMutablePointer(to: &info) { $0.withMemoryRebound(to: rusage_info_t?.self, capacity: 1) { proc_pid_rusage(pid, RUSAGE_INFO_V4, $0) } }
  return r == 0 ? info.ri_phys_footprint : 0
}
final class Fuehler: NSObject, WKScriptMessageHandler {
  private let lock = NSLock(), out: UnsafeMutablePointer<FILE>?
  private let genau = ProcessInfo.processInfo.environment["WPD_AUFSTELLUNG"] != nil
  private var pid: pid_t = 0, seite: pid_t = 0
  init(_ file: String) {
    out = fopen(file, "w")
    super.init()
    Thread.detachNewThread { [self] in
      while true {
        lock.lock()
        let (p, b) = (pid, pid == 0 ? 0 : belegt(pid))
        if b > 0 { fputs("s \(jetzt()) \(b) \(belegt(seite)) \(p)\n", out) }
        lock.unlock()
        usleep(2000)
      }
    }
    Thread.detachNewThread { [self] in
      while true {
        usleep(150_000)
        let p = lock.withLock { pid }
        guard p != 0 else { continue }
        for l in liste(p).split(separator: "\n") where l.hasSuffix("Owned physical footprint (unmapped) (graphics)") {
          let w = l.split(separator: " ").map(String.init), einheit: [String: Double] = ["GB": 1_073_741_824, "MB": 1_048_576, "KB": 1024]
          let mal = einheit[w[1]] ?? 1
          lock.withLock { _ = fputs("t \(jetzt()) \(Int((Double(w[0]) ?? 0) * mal))\n", out) }
        }
      }
    }
  }
  private func liste(_ pid: pid_t) -> String {
    let p = Process(), pipe = Pipe()
    p.executableURL = URL(fileURLWithPath: "/usr/bin/footprint")
    p.arguments = ["\(pid)"]
    p.standardOutput = pipe
    p.standardError = FileHandle.nullDevice
    try? p.run()
    return String(decoding: pipe.fileHandleForReading.readDataToEndOfFile(), as: UTF8.self)
  }
  private func jetzt() -> String { String(format: "%.1f", Date().timeIntervalSince1970 * 1000) }
  /// The process may die and be replaced, so this is asked again and again.
  func suche(_ view: WKWebView) {
    guard let p = view.value(forKey: "_gpuProcessIdentifier") as? NSNumber else { return }
    let q = view.value(forKey: "_webProcessIdentifier") as? NSNumber
    lock.withLock { pid = p.int32Value; seite = q?.int32Value ?? 0; fflush(out) }
  }
  func userContentController(_: WKUserContentController, didReceive m: WKScriptMessage) {
    if m.name == "verlust" { // what iPadOS does; the process belongs to this window alone
      if pid > 1 { kill(pid, SIGKILL) }
      return
    }
    if m.name == "aufstellung" {
      let text = liste("\(m.body)".hasPrefix("Seite") ? seite : pid)
      lock.withLock {
        _ = fputs("F \(jetzt()) \(m.body)\n", out)
        for l in text.split(separator: "\n") { _ = fputs("f \(l)\n", out) }
      }
      return
    }
    if genau, pid != 0 {
      let text = liste(pid)
      lock.withLock { for l in text.split(separator: "\n") { _ = fputs("f \(l)\n", out) } }
    }
    lock.withLock { _ = fputs("p \(jetzt()) \(m.body)\n", out); fflush(out) }
  }
}
let umgebung = ProcessInfo.processInfo.environment
let fuehler = umgebung["WPD_MESSUNG"].map { Fuehler($0) }
setvbuf(stdout, nil, _IOLBF, 0)
/// The system slows down whoever has no window in front.
let wach = ProcessInfo.processInfo.beginActivity(options: [.userInitiated, .latencyCritical], reason: "Messung")
let app = NSApplication.shared
app.setActivationPolicy(.accessory)
let ohr = Ohr(), config = WKWebViewConfiguration()
config.websiteDataStore = .nonPersistent()
config.userContentController.add(ohr, name: "ohr")
config.userContentController.addUserScript(WKUserScript(source: """
  for (const k of ['error', 'warn']) { const o = console[k]; console[k] = (...a) => { webkit.messageHandlers.ohr.postMessage(k + ': ' + a.map((x) => x?.message ?? String(x)).join(' ')); o(...a); }; }
  addEventListener('error', (e) => webkit.messageHandlers.ohr.postMessage('Fehler: ' + e.message + ' ' + e.filename + ':' + e.lineno + ' ' + (e.error?.stack ?? '').replaceAll('\\n', ' < ')));
  addEventListener('unhandledrejection', (e) => webkit.messageHandlers.ohr.postMessage('Fehler: ' + (e.reason?.stack ?? e.reason)));
  """, injectionTime: .atDocumentStart, forMainFrameOnly: true))
if let fuehler { for name in ["phase", "verlust", "aufstellung"] { config.userContentController.add(fuehler, name: name) } }
if let f = umgebung["WPD_SKRIPT"], let js = try? String(contentsOfFile: f, encoding: .utf8) {
  config.userContentController.addUserScript(WKUserScript(source: js, injectionTime: .atDocumentStart, forMainFrameOnly: true))
}
let frist = Double(umgebung["WPD_FRIST"] ?? "") ?? 600
let frame = NSRect(x: 0, y: 0, width: 1366, height: 1024)
let window = NSWindow(contentRect: frame, styleMask: [.borderless], backing: .buffered, defer: false)
let view = WKWebView(frame: frame, configuration: config)
view.navigationDelegate = ohr
// Otherwise WebKit stops drawing as soon as other windows cover this one.
if view.responds(to: NSSelectorFromString("_setWindowOcclusionDetectionEnabled:")) { view.setValue(false, forKey: "windowOcclusionDetectionEnabled") }
// Somebody works at this Mac: nothing to hear, nothing to see, nothing to click on. It has to stay on the screen, though,
// because the pace of the pictures comes from there. WPD_SICHTBAR=1 shows it, for comparison.
let stumm = NSSelectorFromString("_setPageMuted:")
guard view.responds(to: stumm) else { fatalError("webkit.swift: cannot mute the page") }
typealias Stumm = @convention(c) (AnyObject, Selector, UInt) -> Void
unsafeBitCast(view.method(for: stumm), to: Stumm.self)(view, stumm, 1) // _WKMediaAudioMuted
guard (view.value(forKey: "_mediaMutedState") as? NSNumber)?.uintValue == 1 else { fatalError("webkit.swift: the page is not muted") }
if umgebung["WPD_SICHTBAR"] == nil {
  window.alphaValue = 0
  window.ignoresMouseEvents = true
  window.collectionBehavior = [.stationary, .ignoresCycle, .fullScreenNone]
}
window.contentView = view
window.orderBack(nil)
view.load(URLRequest(url: url))
let start = Date()
if let fuehler { Timer.scheduledTimer(withTimeInterval: 0.05, repeats: true) { _ in fuehler.suche(view) } }
var ending = false
Timer.scheduledTimer(withTimeInterval: 1, repeats: true) { _ in
  view.evaluateJavaScript("!!(\(args[3]))") { r, _ in
    let done = r as? Bool ?? false
    guard !ending, done || Date().timeIntervalSince(start) > frist else { return }
    ending = true
    view.takeSnapshot(with: nil) { image, _ in
      if let data = image?.tiffRepresentation, let png = NSBitmapImageRep(data: data)?.representation(using: .png, properties: [:]) { try? png.write(to: URL(fileURLWithPath: args[2])) }
      view.evaluateJavaScript("String(\(args[4]))") { v, e in
        print(v as? String ?? "\(String(describing: e))")
        exit(done ? 0 : 1)
      }
    }
  }
}
app.run()
