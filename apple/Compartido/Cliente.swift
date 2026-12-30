import Foundation
import Security

struct Item: Decodable, Identifiable, Hashable {
    let clase: String, fecha: String, titulo: String, repeticion: String, de: String
    let numero: Int, compartido: Int, mio: Bool
    let hora: String?, hora_fin: String?, lugar: String?, moneda: String?
    let monto: Int?, variable: Int?, cuota: Int?, cuotas: Int?
    let pagado: Bool?, saltado: Bool?, vencido: Bool?, reservado: Bool?
    let color: String?, para: String?, ocurrencia: String?
    enum CodingKeys: String, CodingKey { case clase, fecha, titulo, repeticion, de, numero = "id", compartido, mio, hora, hora_fin, lugar, moneda, monto, variable, cuota, cuotas, pagado, saltado, vencido, reservado, color, para, ocurrencia }
    var id: String { "\(clase)-\(numero)-\(fecha)" }
    var esPago: Bool { clase == "pago" }
    var pendiente: Bool { esPago && pagado != true && saltado != true }
}
struct Totales: Decodable { let ingresos: Int, gastos: Int }
struct EnUna: Decodable { let moneda: String, ingresos: Int, gastos: Int }
struct Sugerido: Decodable, Hashable { let comercio: String?, fecha: String?, monto: Int?, moneda: String?, dudoso: Bool, categoria: String? }
struct PorRevisar: Decodable, Identifiable, Hashable { let id: Int, nombre: String, sugerido: Sugerido? }
struct Nota: Decodable, Identifiable { let id: Int, texto: String, hecha: Int, origen: String }
struct Dia: Decodable, Identifiable { let fecha: String, items: [Item]; var id: String { fecha } }
struct Inicio: Decodable { let hoy: String, atrasados: [Item], por_revisar: Int, por_pagar: [String: Int], por_pagar_mes: [String: Int]?, mes_en_una: EnUna?, dias: [Dia], mes: [String: Totales], notas: [Nota] }
struct Persona: Decodable { let id: Int, nombre: String, privacidad: String? }
struct Yo: Decodable { let id: Int, nombre: String, moneda: String, zona: String, hoy: String, hogar: [Persona], categorias: [String: [String]], metodos: [String], privacidad: String?, tipo_cambio: Int?, cambio_hoy: Int?, negocio_en_casa: Bool? }
struct Movimiento: Decodable, Identifiable { let id: Int, tipo: String, monto: Int, moneda: String, fecha: String, categoria: String, detalle: String, compartido: Int, recibo_id: Int?, de: String, mio: Bool }
struct Grupo: Decodable { let nombre: String, moneda: String, monto: Int }
struct Finanzas: Decodable { let totales: [String: Totales], categorias: [Grupo], personas: [Grupo], movimientos: [Movimiento], en_una: EnUna?, por_revisar: [PorRevisar]?, solo_totales: Bool?, negocio_sumado: Bool? }
struct Entrada: Decodable, Identifiable { let id: Int, monto: Int, moneda: String, fecha: String, cliente: String, detalle: String, metodo: String, recibo_id: Int? }
struct Negocio: Decodable { let meses: [String: [Int]], ingresos: [Entrada], en_una: EnUna? }
struct Recordatorio: Decodable { let clave: String, cuando: String, titulo: String, texto: String }
struct ReciboSubido: Decodable { let id: Int, nombre: String }
struct Aviso: Decodable, Identifiable { let id: Int, clave: String, titulo: String, texto: String, leido: Int?, clase: String?, ref: Int? }
struct Dispositivo: Decodable, Identifiable { let id: Int, nombre: String, usado: String, este: Bool }
/// Cualquier cosa guardada, completa, para editarla. Cada tabla trae solo sus campos.
struct Ficha: Decodable {
    let id: Int, usuario_id: Int
    let tipo: String?, detalle: String?, categoria: String?, moneda: String?, fecha: String?, cliente: String?, metodo: String?
    let titulo: String?, inicio: String?, fin: String?, lugar: String?, notas: String?, repeticion: String?, hasta: String?, avisar: String?
    let nombre: String?, vence: String?, proximo: String?, texto: String?
    let monto: Int?, compartido: Int?, recibo_id: Int?, recordar: Int?, recordar2: Int?, para: Int?, ocupado: Int?, todo_dia: Int?, variable: Int?, cuotas: Int?
}
struct Frase: Decodable { let texto: String }
struct Vacio: Decodable {}
private struct MensajeError: Decodable { let error: String }

struct Falla: LocalizedError {
    let mensaje: String, estado: Int
    var errorDescription: String? { mensaje }
}

/// Dirección del servidor y llave de la sesión. La llave vive en el llavero del aparato.
enum Credencial {
    private static let base: [String: Any] = [kSecClass as String: kSecClassGenericPassword, kSecAttrService as String: "agenda-finanzas", kSecAttrAccount as String: "sesion"]
    static var servidor: String {
        get { UserDefaults.standard.string(forKey: "servidor") ?? "" }
        set { UserDefaults.standard.set(newValue, forKey: "servidor") }
    }
    static var token: String? {
        get {
            var q = base; q[kSecReturnData as String] = true
            var r: CFTypeRef?
            guard SecItemCopyMatching(q as CFDictionary, &r) == errSecSuccess, let d = r as? Data else { return nil }
            return String(data: d, encoding: .utf8)
        }
        set {
            SecItemDelete(base as CFDictionary)
            guard let newValue else { return }
            var q = base; q[kSecValueData as String] = Data(newValue.utf8)
            q[kSecAttrAccessible as String] = kSecAttrAccessibleAfterFirstUnlock // Siri y los avisos la usan con el teléfono bloqueado
            SecItemAdd(q as CFDictionary, nil)
        }
    }
}

enum Cliente {
    static func direccion(_ escrita: String) -> String {
        var t = escrita.trimmingCharacters(in: .whitespacesAndNewlines)
        while t.hasSuffix("/") { t.removeLast() }
        if t.isEmpty || t.contains("://") { return t }
        // Una dirección de internet va cifrada; un nombre o número de la casa, con su puerto, no.
        let publica = t.contains(".") && !t.contains(":") && !t.hasSuffix(".local") && t.last?.isLetter == true
        return (publica ? "https://" : "http://") + t
    }
    static func pedir<T: Decodable>(_ metodo: String, _ ruta: String, _ cuerpo: [String: Any]? = nil, como tipo: T.Type = T.self) async throws -> T {
        try await mandar(metodo, ruta, datos: cuerpo.map { try JSONSerialization.data(withJSONObject: $0) }, cabeceras: cuerpo == nil ? [:] : ["Content-Type": "application/json"])
    }
    static func subir(_ datos: Data, nombre: String, pendiente: Bool) async throws -> ReciboSubido {
        try await mandar("POST", "recibos", datos: datos, cabeceras: ["X-Nombre": nombre.addingPercentEncoding(withAllowedCharacters: .alphanumerics) ?? "recibo", "X-Pendiente": pendiente ? "1" : "0"])
    }
    static func bajar(_ ruta: String) async throws -> Data { try await crudo("GET", ruta, datos: nil, cabeceras: [:]) }
    private static func mandar<T: Decodable>(_ metodo: String, _ ruta: String, datos: Data?, cabeceras: [String: String]) async throws -> T {
        try JSONDecoder().decode(T.self, from: await crudo(metodo, ruta, datos: datos, cabeceras: cabeceras))
    }
    private static func crudo(_ metodo: String, _ ruta: String, datos: Data?, cabeceras: [String: String]) async throws -> Data {
        guard let url = URL(string: "\(Credencial.servidor)/api/\(ruta)"), url.host != nil else { throw Falla(mensaje: "Escriba la dirección del servidor", estado: 0) }
        var p = URLRequest(url: url, timeoutInterval: 20)
        p.httpMethod = metodo; p.httpBody = datos; p.httpShouldHandleCookies = false
        p.setValue("app", forHTTPHeaderField: "X-Cliente")
        if let t = Credencial.token { p.setValue("Bearer \(t)", forHTTPHeaderField: "Authorization") }
        for (k, v) in cabeceras { p.setValue(v, forHTTPHeaderField: k) }
        let d: Data, r: URLResponse
        do { (d, r) = try await URLSession.shared.data(for: p) } catch { throw Falla(mensaje: "No hay conexión con el servidor", estado: 0) }
        let estado = (r as? HTTPURLResponse)?.statusCode ?? 0
        guard estado < 300 else {
            throw Falla(mensaje: (try? JSONDecoder().decode(MensajeError.self, from: d).error) ?? "Algo falló en el servidor", estado: estado)
        }
        return d
    }
}
