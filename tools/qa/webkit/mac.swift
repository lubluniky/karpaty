// Открыть страницу в системном WebKit этого Мака: тот же движок и Metal, что в Safari. Окно за краем экрана, фокус не забирает.
//   wk <адрес> <файл.png|-> [--size 1194x834] [--timeout 60] [--inject probe.js] [--ready 'js → true'] [--eval 'js']
// --trust-any пускает самодельный сертификат только в этом запуске, связку ключей не трогает. Печатает JSON {ok, sec, value, console}.
import Cocoa
import WebKit
let a = CommandLine.arguments
func opt(_ n: String, _ d: String) -> String { if let i = a.firstIndex(of: "--" + n), i + 1 < a.count { return a[i + 1] }; return d }
let wh = opt("size", "1194x834").split(separator: "x").map { Double($0)! }, from = Date()
var lines: [String] = []
func finish(_ ok: Bool, _ value: Any?) -> Never {
  let o: [String: Any] = ["ok": ok, "sec": Date().timeIntervalSince(from), "value": value ?? NSNull(), "console": lines]
  FileHandle.standardOutput.write(try! JSONSerialization.data(withJSONObject: o)); print(""); exit(ok ? 0 : 1)
}
class D: NSObject, WKNavigationDelegate, WKScriptMessageHandler {
  func userContentController(_ c: WKUserContentController, didReceive m: WKScriptMessage) { if lines.count < 40 { lines.append("\(m.body)") } }
  func webView(_ w: WKWebView, didFailProvisionalNavigation n: WKNavigation!, withError e: Error) { lines.append("не открылась: \(e.localizedDescription)"); finish(false, nil) }
  func webViewWebContentProcessDidTerminate(_ w: WKWebView) { lines.append("ВКЛАДКА УПАЛА"); finish(false, nil) }
  func webView(_ w: WKWebView, didReceive ch: URLAuthenticationChallenge, completionHandler h: @escaping (URLSession.AuthChallengeDisposition, URLCredential?) -> Void) {
    if a.contains("--trust-any"), let t = ch.protectionSpace.serverTrust { h(.useCredential, URLCredential(trust: t)) } else { h(.performDefaultHandling, nil) }
  }
}
let app = NSApplication.shared; app.setActivationPolicy(.prohibited)
let d = D(), c = WKWebViewConfiguration(); c.userContentController.add(d, name: "log"); c.websiteDataStore = .nonPersistent(); c.mediaTypesRequiringUserActionForPlayback = []
c.userContentController.addUserScript(WKUserScript(source: """
(() => { const say = (s) => { try { webkit.messageHandlers.log.postMessage(String(s).slice(0, 900)) } catch {} };
for (const k of ['error', 'warn']) { const f = console[k]; console[k] = (...x) => { say(k + ': ' + x.map((v) => v?.stack ? v.message + ' ' + v.stack : String(v)).join(' ')); f.apply(console, x) } }
addEventListener('error', (e) => say('ошибка: ' + (e.message ?? 'не загрузилось ' + (e.target?.src ?? e.target?.href))), true); addEventListener('unhandledrejection', (e) => say('ошибка: ' + (e.reason?.message ?? e.reason))) })();
""", injectionTime: .atDocumentStart, forMainFrameOnly: true))
if opt("inject", "") != "" { c.userContentController.addUserScript(WKUserScript(source: try! String(contentsOfFile: opt("inject", ""), encoding: .utf8), injectionTime: .atDocumentStart, forMainFrameOnly: true)) }
let rect = NSRect(x: -20000, y: -20000, width: wh[0], height: wh[1]), w = WKWebView(frame: NSRect(origin: .zero, size: rect.size), configuration: c); w.navigationDelegate = d
let sel = NSSelectorFromString("_setWindowOcclusionDetectionEnabled:")
if w.responds(to: sel) { typealias F = @convention(c) (AnyObject, Selector, Bool) -> Void; unsafeBitCast(w.method(for: sel), to: F.self)(w, sel, false) }
class Win: NSWindow { override func constrainFrameRect(_ r: NSRect, to s: NSScreen?) -> NSRect { r } }
let win = Win(contentRect: rect, styleMask: .borderless, backing: .buffered, defer: false); win.contentView = w; win.orderBack(nil)
w.load(URLRequest(url: URL(string: a[1])!))
let ready = opt("ready", "document.documentElement.dataset.ready === '1'"), limit = Double(opt("timeout", "60"))!
func shoot(_ ok: Bool) {
  w.callAsyncJavaScript("return await (" + opt("eval", "null") + ")", in: nil, in: .page) { r in
    var v: Any? = nil; if case .success(let x) = r { v = x } else if case .failure(let e) = r { lines.append("eval: \((e as NSError).userInfo["WKJavaScriptExceptionMessage"] ?? e.localizedDescription)") }
    if a[2] == "-" { finish(ok, v) }
    let s = WKSnapshotConfiguration(); s.snapshotWidth = NSNumber(value: wh[0])
    w.takeSnapshot(with: s) { img, _ in
      if let t = img?.tiffRepresentation, let b = NSBitmapImageRep(data: t), let p = b.representation(using: .png, properties: [:]) { try? p.write(to: URL(fileURLWithPath: a[2])) }
      finish(ok, v)
    }
  }
}
Timer.scheduledTimer(withTimeInterval: 0.25, repeats: true) { t in
  if Date().timeIntervalSince(from) > limit { t.invalidate(); lines.append("не готова за \(limit) с"); shoot(false); return }
  w.evaluateJavaScript(ready) { r, _ in if (r as? Bool) == true, t.isValid { t.invalidate(); DispatchQueue.main.asyncAfter(deadline: .now() + 0.6) { shoot(true) } } }
}
app.run()
