import XCTest

/// Real fingers for tools/ipad.ts: fetches one command after the other from the tool's own server and carries it out in
/// the simulator. Runs until the command "ende".
final class Treiber: XCTestCase {
    private let safari = XCUIApplication(bundleIdentifier: "com.apple.mobilesafari")
    private let board = XCUIApplication(bundleIdentifier: "com.apple.springboard")

    func testTreiber() throws {
        continueAfterFailure = true
        let server = ProcessInfo.processInfo.environment["WPD_SERVER"] ?? "http://127.0.0.1:4599"
        while true {
            guard let c = ask(server + "/naechster", nil), let was = c["was"] as? String else { Thread.sleep(forTimeInterval: 0.3); continue }
            if was == "ende" { return }
            var r: [String: Any] = ["ok": true]
            do { r["wert"] = try run(was, c) ?? NSNull() } catch { r = ["ok": false, "wert": "\(error)"] }
            _ = ask(server + "/antwort", r)
        }
    }

    private func app(_ c: [String: Any]) -> XCUIApplication {
        switch c["app"] as? String {
        case "safari": return safari
        case "board", nil: return board
        case let id?: return XCUIApplication(bundleIdentifier: id)
        }
    }

    private struct Fehler: Error, CustomStringConvertible { let description: String }

    private func run(_ was: String, _ c: [String: Any]) throws -> Any? {
        // Points of the screen, whatever app is in front.
        func point(_ x: String, _ y: String) -> XCUICoordinate {
            board.coordinate(withNormalizedOffset: .zero).withOffset(CGVector(dx: c[x] as? Double ?? 0, dy: c[y] as? Double ?? 0))
        }
        switch was {
        case "tippen": point("x", "y").tap()
        case "ziehen": point("x", "y").press(forDuration: c["halten"] as? Double ?? 0.05, thenDragTo: point("x2", "y2"), withVelocity: 500, thenHoldForDuration: 0.15)
        case "home": XCUIDevice.shared.press(.home)
        case "drehen": XCUIDevice.shared.orientation = (c["quer"] as? Bool ?? true) ? .landscapeLeft : .portrait
        case "starten": app(c).activate()
        case "beenden": app(c).terminate()
        case "groesse": let f = board.frame; return [f.width, f.height]
        case "baum": return app(c).debugDescription
        case "druecken":
            let name = c["name"] as? String ?? ""
            let e = app(c).descendants(matching: .any).matching(NSPredicate(format: "label == %@ OR identifier == %@", name, name)).firstMatch
            guard e.waitForExistence(timeout: c["warten"] as? Double ?? 8) else { throw Fehler(description: "nicht gefunden: \(name)") }
            if e.isHittable { e.tap() } else { e.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.5)).tap() }
        default: throw Fehler(description: "unbekannt: \(was)")
        }
        return nil
    }

    private func ask(_ url: String, _ body: [String: Any]?) -> [String: Any]? {
        var q = URLRequest(url: URL(string: url)!, timeoutInterval: 40)
        if let body { q.httpMethod = "POST"; q.httpBody = try? JSONSerialization.data(withJSONObject: body) }
        var out: [String: Any]?
        let done = DispatchSemaphore(value: 0)
        URLSession.shared.dataTask(with: q) { d, _, _ in
            if let d { out = try? JSONSerialization.jsonObject(with: d) as? [String: Any] }
            done.signal()
        }.resume()
        done.wait()
        return out
    }
}
