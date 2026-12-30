import SwiftUI

extension Color {
    init(_ hex: UInt32) { self.init(red: Double(hex >> 16 & 255) / 255, green: Double(hex >> 8 & 255) / 255, blue: Double(hex & 255) / 255) }
    static let noche = Color(0x013A30), selva = Color(0x02573D), hoja = Color(0x0E7A4C), menta = Color(0x5EE08A)
    static let crema = Color(0xF7F4EC), cafe = Color(0x7A4A22), arena = Color(0xE0B083), azul = Color(0x2F6DA8)
}

enum Formato {
    static let espanol = Locale(identifier: "es_CR")
    static func monto(_ centimos: Int, _ moneda: String) -> String {
        let f = NumberFormatter()
        f.numberStyle = .currency; f.locale = Locale(identifier: moneda == "USD" ? "en_US" : "es_CR")
        f.currencyCode = moneda; f.currencySymbol = moneda == "USD" ? "$" : "₡"
        f.minimumFractionDigits = centimos % 100 == 0 ? 0 : 2; f.maximumFractionDigits = 2
        return f.string(from: NSNumber(value: Double(centimos) / 100)) ?? "\(centimos / 100)"
    }
    static func numero(_ centimos: Int) -> String { centimos % 100 == 0 ? "\(centimos / 100)" : String(format: "%d,%02d", centimos / 100, centimos % 100) }
    static func plata(_ t: [String: Int]) -> String { t.sorted { $0.key < $1.key }.map { monto($0.value, $0.key) }.joined(separator: " y ") }
    /// Misma regla que el servidor: un separador final con una o dos cifras es decimal.
    static func leerMonto(_ texto: String) -> Int? {
        let t = texto.filter { !$0.isWhitespace && $0 != "₡" && $0 != "$" }
        guard let m = t.wholeMatch(of: /([0-9]+|[0-9]{1,3}(?:[.,][0-9]{3})+)(?:[.,]([0-9]{1,2}))?/) else { return nil }
        let enteros = m.1.filter(\.isNumber), dec = m.2.map(String.init) ?? ""
        guard enteros.count < 13, let e = Int(enteros), let d = Int(dec.padding(toLength: 2, withPad: "0", startingAt: 0)) else { return nil }
        let c = e * 100 + d
        return c > 0 ? c : nil
    }
    private static func formato(_ f: String) -> DateFormatter { let d = DateFormatter(); d.locale = Locale(identifier: "en_US_POSIX"); d.dateFormat = f; return d }
    static func fecha(_ d: Date) -> String { formato("yyyy-MM-dd").string(from: d) }
    static func fechaHora(_ d: Date) -> String { formato("yyyy-MM-dd'T'HH:mm").string(from: d) }
    static func dia(_ t: String) -> Date { formato("yyyy-MM-dd").date(from: t) ?? .now }
    /// "2026-12-30T09:00" en hora de pared, sin cambiar de huso.
    static func momento(_ t: String) -> Date { let f = formato("yyyy-MM-dd'T'HH:mm"); f.isLenient = true; return f.date(from: t) ?? dia(String(t.prefix(10))) }
    static func bonita(_ t: String, _ plantilla: String = "EEEEdMMMM") -> String {
        let f = DateFormatter(); f.locale = espanol; f.setLocalizedDateFormatFromTemplate(plantilla)
        let s = f.string(from: dia(t)); return s.prefix(1).uppercased() + s.dropFirst()
    }
    static func hora(_ h: String) -> String {
        let p = h.split(separator: ":").compactMap { Int($0) }
        guard p.count == 2 else { return h }
        return "\(p[0] % 12 == 0 ? 12 : p[0] % 12):\(h.suffix(2)) \(p[0] < 12 ? "a. m." : "p. m.")"
    }
}
