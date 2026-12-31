import XCTest
@testable import AgendaFinanzas

final class FormatoTests: XCTestCase {
    func testMontos() {
        for (t, c) in [("12500", 1250000), ("12.500", 1250000), ("₡12 500,5", 1250050), ("12,500.50", 1250050), ("0,75", 75)] { XCTAssertEqual(Formato.leerMonto(t), c, t) }
        for t in ["", "0", "-5", "1.2.3", "abc"] { XCTAssertNil(Formato.leerMonto(t), t) }
        XCTAssertEqual(Formato.monto(999, "USD"), "$9.99")
    }
    func testDireccion() {
        XCTAssertEqual(Cliente.direccion(" 192.168.1.20:8377/ "), "http://192.168.1.20:8377")
        XCTAssertEqual(Cliente.direccion("https://agenda.ejemplo"), "https://agenda.ejemplo")
        XCTAssertEqual(Cliente.direccion("agenda.ejemplo.com"), "https://agenda.ejemplo.com")
        XCTAssertEqual(Cliente.direccion("server-perezoso:8377"), "http://server-perezoso:8377")
        XCTAssertEqual(Cliente.direccion("192.168.1.20"), "http://192.168.1.20")
    }
    /// Con un servidor de prueba encendido (variables PRUEBA_*), confirma que la app entiende sus respuestas.
    func testServidorReal() async throws {
        let e = ProcessInfo.processInfo.environment
        guard let s = e["PRUEBA_SERVIDOR"] else { throw XCTSkip("Sin servidor de prueba") }
        struct L: Decodable { let token: String }
        Credencial.servidor = s; Credencial.token = nil
        let l: L = try await Cliente.pedir("POST", "entrar", ["usuario": "diego", "clave": "una-clave-larga"])
        let hoy = Formato.fecha(.now)
        Credencial.token = l.token
        XCTAssertEqual(Credencial.token, l.token)
        let _: Vacio = try await Cliente.pedir("POST", "pagos", ["nombre": "Luz", "monto": 100, "moneda": "CRC", "vence": hoy, "repeticion": "mensual", "cuotas": 3, "categoria": "Servicios", "recordar": 0])
        let _: Vacio = try await Cliente.pedir("POST", "movimientos", ["tipo": "gasto", "monto": 100, "moneda": "USD", "fecha": hoy, "categoria": "Comida"])
        let _: Vacio = try await Cliente.pedir("POST", "negocio", ["monto": 100, "moneda": "USD", "fecha": hoy, "metodo": "Zelle"])
        let i: Inicio = try await Cliente.pedir("GET", "inicio"); XCTAssertEqual(i.dias.count, 8)
        let f: Finanzas = try await Cliente.pedir("GET", "finanzas?mes=\(hoy.prefix(7))&ambito=mias"); XCTAssertFalse(f.movimientos.isEmpty)
        let n: Negocio = try await Cliente.pedir("GET", "negocio?anio=\(hoy.prefix(4))"); XCTAssertFalse(n.ingresos.isEmpty)
        let _: Yo = try await Cliente.pedir("GET", "yo")
        let r = try await Cliente.subir(Data("%PDF-1.7 x".utf8), nombre: "recibo de luz.pdf", pendiente: true); XCTAssertEqual(r.nombre, "recibo de luz.pdf")
        // Todo lo que se abre para editar tiene que entenderse, y el cambio tiene que quedar.
        let _: Vacio = try await Cliente.pedir("POST", "eventos", ["titulo": "Dentista", "inicio": "\(hoy)T09:00", "fin": "\(hoy)T10:00", "repeticion": "semanal", "recordar": 60, "notas": "Llevar examen"])
        let a: Inicio = try await Cliente.pedir("GET", "inicio")
        let ev = try XCTUnwrap(a.dias[0].items.first { $0.titulo == "Dentista" }), pg = try XCTUnwrap(a.dias[0].items.first { $0.titulo == "Luz" })
        var fe: Ficha = try await Cliente.pedir("GET", "eventos/\(ev.numero)"); XCTAssertEqual(fe.notas, "Llevar examen"); XCTAssertEqual(Formato.fechaHora(Formato.momento(fe.inicio!)), "\(hoy)T09:00")
        fe = try await Cliente.pedir("PATCH", "eventos/\(ev.numero)", ["titulo": "Doctor", "recordar": NSNull(), "hasta": hoy]); XCTAssertEqual(fe.titulo, "Doctor"); XCTAssertNil(fe.recordar); XCTAssertEqual(fe.hasta, hoy)
        let fp: Ficha = try await Cliente.pedir("GET", "pagos/\(pg.numero)"); XCTAssertEqual(fp.proximo, hoy); XCTAssertEqual(fp.cuotas, 3)
        let fm: Ficha = try await Cliente.pedir("PATCH", "movimientos/\(f.movimientos[0].id)", ["recibo_id": r.id]); XCTAssertEqual(fm.recibo_id, r.id)
        let fn: Ficha = try await Cliente.pedir("GET", "negocio/\(n.ingresos[0].id)"); XCTAssertEqual(fn.metodo, "Zelle")
        struct A: Decodable { let avisos: [Aviso] }; let _: A = try await Cliente.pedir("GET", "avisos")
        struct D: Decodable { let dispositivos: [Dispositivo] }; let d: D = try await Cliente.pedir("GET", "dispositivos"); XCTAssertTrue(d.dispositivos.contains { $0.este })
    }
    func testRenglonesDelRecibo() {
        let l = [("₡11.300", CGRect(x: 0.7, y: 0.201, width: 0.2, height: 0.03)), ("SODA TAPIA", CGRect(x: 0.2, y: 0.9, width: 0.4, height: 0.04)), ("TOTAL", CGRect(x: 0.1, y: 0.2, width: 0.2, height: 0.03))]
        XCTAssertEqual(Lector.renglones(l), "SODA TAPIA\nTOTAL ₡11.300")
        XCTAssertEqual(Formato.numero(50530), "505,30")
    }
    func testMuestraUnaFotoComoPagina() throws {
        let c = try XCTUnwrap(CGContext(data: nil, width: 200, height: 300, bitsPerComponent: 8, bytesPerRow: 0, space: CGColorSpaceCreateDeviceRGB(), bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue))
        let datos = NSMutableData(), d = try XCTUnwrap(CGImageDestinationCreateWithData(datos, "public.jpeg" as CFString, 1, nil))
        CGImageDestinationAddImage(d, try XCTUnwrap(c.makeImage()), nil); CGImageDestinationFinalize(d)
        XCTAssertEqual(VerRecibo.preparar(datos as Data)?.pageCount, 1)
        XCTAssertNil(VerRecibo.preparar(Data("hola".utf8)))
    }
    func testLeeUnReciboDibujado() async throws {
        let c = try XCTUnwrap(CGContext(data: nil, width: 900, height: 700, bitsPerComponent: 8, bytesPerRow: 0, space: CGColorSpaceCreateDeviceRGB(), bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue))
        c.setFillColor(CGColor(red: 1, green: 1, blue: 1, alpha: 1)); c.fill(CGRect(x: 0, y: 0, width: 900, height: 700))
        for (t, x, y) in [("SODA TAPIA", 80, 580), ("Fecha: 09/12/2026", 80, 440), ("TOTAL", 80, 200), ("₡11.300,00", 520, 200)] {
            let linea = CTLineCreateWithAttributedString(NSAttributedString(string: t, attributes: [.font: CTFontCreateWithName("Helvetica" as CFString, 54, nil)]))
            c.textPosition = CGPoint(x: x, y: y); CTLineDraw(linea, c)
        }
        let datos = NSMutableData(), d = try XCTUnwrap(CGImageDestinationCreateWithData(datos, "public.png" as CFString, 1, nil))
        CGImageDestinationAddImage(d, try XCTUnwrap(c.makeImage()), nil); CGImageDestinationFinalize(d)
        let t = await Lector.texto(datos as Data)
        print("LEIDO:", t)
        XCTAssertTrue(t.contains("TAPIA") && t.contains("09/12/2026") && t.contains("11.300"), t)
    }
}
