// Снимок страницы в WebKit этого мака: Metal и настоящий ASTC, как на iPad. Окна на экране нет. Зовёт tools/tex/mac.mjs.
// webkit АДРЕС out.png ширина высота [секунды]: печатает консоль, ждёт data-ready=1, снимает. Кадры идут по таймеру, скорость по нему не мерить.
import WebKit
let a = CommandLine.arguments, W = Double(a[3])!, H = Double(a[4])!, limit = a.count > 5 ? Double(a[5])! : 60
class L: NSObject, WKScriptMessageHandler { func userContentController(_ u: WKUserContentController, didReceive m: WKScriptMessage) { print("консоль:", m.body) } }
class D: NSObject, WKNavigationDelegate { func webView(_ w: WKWebView, didFailProvisionalNavigation n: WKNavigation!, withError e: Error) { print("переход:", e) }; func webView(_ w: WKWebView, didFinish n: WKNavigation!) { print("открыта") }; func webViewWebContentProcessDidTerminate(_ w: WKWebView) { print("процесс страницы умер") } }
setbuf(stdout, nil)
let app = NSApplication.shared; app.setActivationPolicy(.prohibited)
let c = WKWebViewConfiguration(), l = L(); c.userContentController.add(l, name: "log")
c.userContentController.addUserScript(WKUserScript(source: "globalThis.requestAnimationFrame = (f) => setTimeout(() => f(performance.now()), 16); globalThis.cancelAnimationFrame = clearTimeout; for (const k of ['log','warn','error']) { const f = console[k]; console[k] = (...a) => { webkit.messageHandlers.log.postMessage(k + ' ' + a.map(String).join(' ')); f.apply(console, a); }; } addEventListener('error', (e) => webkit.messageHandlers.log.postMessage('ошибка ' + e.message)); addEventListener('unhandledrejection', (e) => webkit.messageHandlers.log.postMessage('отказ ' + e.reason));", injectionTime: .atDocumentStart, forMainFrameOnly: true))
c.preferences.setValue(true, forKey: "developerExtrasEnabled")
let v = WKWebView(frame: NSRect(x: 0, y: 0, width: W, height: H), configuration: c), w = NSWindow(contentRect: NSRect(x: -5000, y: -5000, width: W, height: H), styleMask: .borderless, backing: .buffered, defer: false); w.contentView = v; w.orderBack(nil)
v.setValue(false, forKey: "windowOcclusionDetectionEnabled"); let dd = D(); v.navigationDelegate = dd; v.load(URLRequest(url: URL(string: a[1])!)); let t0 = Date(); var done = false
Timer.scheduledTimer(withTimeInterval: 0.3, repeats: true) { t in
  v.evaluateJavaScript("document.documentElement.dataset.ready === '1' ? JSON.stringify(globalThis.karpatyTex ?? 1) : ''") { r, _ in
    let s = r as? String ?? ""; if done || (s.isEmpty && Date().timeIntervalSince(t0) < limit) { return }; done = true; t.invalidate(); print(s.isEmpty ? "НЕ ДОЖДАЛСЯ" : "итог: \(s)")
    let q = WKSnapshotConfiguration(); q.snapshotWidth = NSNumber(value: W); v.takeSnapshot(with: q) { i, e in
      if let i, let d = i.tiffRepresentation, let b = NSBitmapImageRep(data: d), let p = b.representation(using: .png, properties: [:]) { try! p.write(to: URL(fileURLWithPath: a[2])) } else { print("снимок:", e as Any) }; exit(s.isEmpty ? 1 : 0) } } }
app.run()
