import SwiftUI
import Vision
import PDFKit

/// Lee el texto del recibo en el propio aparato. La imagen no sale de aquí más que hacia su servidor.
enum Lector {
    static func texto(_ datos: Data) async -> String {
        await Task.detached(priority: .userInitiated) { imagenes(datos).map(leer).joined(separator: "\n") }.value
    }
    private static func imagenes(_ d: Data) -> [(CGImage, CGImagePropertyOrientation)] {
        if d.starts(with: Data("%PDF".utf8)) {
            guard let pdf = PDFDocument(data: d) else { return [] }
            return (0..<min(pdf.pageCount, 3)).compactMap { n in pdf.page(at: n).flatMap(pintar).map { ($0, .up) } }
        }
        guard let f = CGImageSourceCreateWithData(d as CFData, nil), let i = CGImageSourceCreateImageAtIndex(f, 0, nil) else { return [] }
        let p = CGImageSourceCopyPropertiesAtIndex(f, 0, nil) as? [CFString: Any]
        let giro = (p?[kCGImagePropertyOrientation] as? NSNumber)?.uint32Value ?? 1
        return [(i, CGImagePropertyOrientation(rawValue: giro) ?? .up)]
    }
    private static func pintar(_ pagina: PDFPage) -> CGImage? {
        let caja = pagina.bounds(for: .mediaBox)
        guard caja.width > 0, caja.height > 0 else { return nil }
        let escala = min(2200 / max(caja.width, caja.height), 4)
        let ancho = Int(caja.width * escala), alto = Int(caja.height * escala)
        guard ancho > 0, alto > 0, let c = CGContext(data: nil, width: ancho, height: alto, bitsPerComponent: 8, bytesPerRow: 0, space: CGColorSpaceCreateDeviceRGB(), bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue) else { return nil }
        c.setFillColor(CGColor(red: 1, green: 1, blue: 1, alpha: 1)); c.fill(CGRect(x: 0, y: 0, width: ancho, height: alto))
        c.scaleBy(x: escala, y: escala); c.translateBy(x: -caja.minX, y: -caja.minY)
        pagina.draw(with: .mediaBox, to: c)
        return c.makeImage()
    }
    private static func leer(_ i: (CGImage, CGImagePropertyOrientation)) -> String {
        let pedido = VNRecognizeTextRequest()
        pedido.recognitionLevel = .accurate; pedido.recognitionLanguages = ["es-ES", "en-US"]; pedido.usesLanguageCorrection = false
        try? VNImageRequestHandler(cgImage: i.0, orientation: i.1).perform([pedido])
        return renglones((pedido.results ?? []).compactMap { o in o.topCandidates(1).first.map { ($0.string, o.boundingBox) } })
    }
    /// En un recibo, "TOTAL" y el monto vienen en columnas separadas: se juntan los que están a la misma altura.
    static func renglones(_ l: [(String, CGRect)]) -> String {
        var filas: [[(String, CGRect)]] = []
        for x in l.sorted(by: { $0.1.midY > $1.1.midY }) {
            if let u = filas.last?.first, abs(u.1.midY - x.1.midY) < min(u.1.height, x.1.height) * 0.6 { filas[filas.count - 1].append(x) } else { filas.append([x]) }
        }
        return filas.map { $0.sorted { $0.1.minX < $1.1.minX }.map(\.0).joined(separator: " ") }.joined(separator: "\n")
    }
    /// Manda el texto al servidor, que propone comercio, fecha y total.
    static func proponer(_ recibo: Int, _ datos: Data) async throws -> Sugerido? {
        let t = await texto(datos)
        guard !t.isEmpty else { return nil }
        struct R: Decodable { let sugerido: Sugerido? }
        let r: R = try await Cliente.pedir("POST", "recibos/\(recibo)/texto", ["texto": String(t.prefix(20000))])
        return r.sugerido
    }
}
