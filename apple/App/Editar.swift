import SwiftUI
import PDFKit

/// Trae lo guardado y lo abre en el mismo formulario con que se crea.
struct Editar: View {
    @EnvironmentObject var sesion: Sesion
    @Environment(\.dismiss) private var cerrar
    let abierto: Sesion.Abierto
    @State private var ficha: Ficha?
    @State private var fallo = false
    var body: some View {
        if let ficha { Formulario(hoja: hoja(ficha), ficha: ficha, dia: abierto.fecha) } else {
            NavigationStack {
                Group { if fallo { Text("No se pudo abrir.").foregroundStyle(.secondary) } else { ProgressView() } }
                    .frame(maxWidth: .infinity, maxHeight: .infinity)
                    .toolbar { ToolbarItem(placement: .cancellationAction) { Button("Cancelar") { cerrar() } } }
            }
            .frame(minWidth: 320, minHeight: 420).conErrores()
            .task {
                await sesion.intentar { ficha = try await Cliente.pedir("GET", "\(abierto.tabla)/\(abierto.numero)") }
                fallo = ficha == nil
            }
        }
    }
    private func hoja(_ f: Ficha) -> Hoja {
        switch abierto.tabla {
        case "eventos": return .evento
        case "pagos": return .pago
        case "negocio": return .negocio
        case "notas": return .apunte
        default: return f.tipo == "ingreso" ? .ingreso : .gasto
        }
    }
}

/// Con una ventana abierta, el aviso de error tiene que salir encima de ella y no en la pantalla de atrás.
private struct ConErrores: ViewModifier {
    @EnvironmentObject var sesion: Sesion
    @State private var marca = UUID()
    func body(content: Content) -> some View {
        content
            .onAppear { sesion.hojas.append(marca) }
            .onDisappear { sesion.hojas.removeAll { $0 == marca } }
            .alert("Aviso", isPresented: Binding(get: { sesion.error != nil && sesion.hojas.last == marca }, set: { if !$0 { sesion.error = nil } })) { Button("Entendido") {} } message: { Text(sesion.error ?? "") }
    }
}
extension View { func conErrores() -> some View { modifier(ConErrores()) } }

struct BotonRecibo: View {
    @EnvironmentObject var sesion: Sesion
    let recibo: Int?
    var body: some View {
        if let recibo { Button { sesion.viendo = .init(id: recibo) } label: { Image(systemName: "paperclip") }.buttonStyle(.borderless).accessibilityLabel("Ver recibo") }
    }
}

struct VerRecibo: View {
    @EnvironmentObject var sesion: Sesion
    @Environment(\.dismiss) private var cerrar
    let recibo: Int
    @State private var hoja: PDFDocument?
    @State private var fallo = false
    var body: some View {
        NavigationStack {
            Group {
                if let hoja { Paginas(hoja: hoja) } else if fallo { Text("No se pudo mostrar el recibo.").foregroundStyle(.secondary) } else { ProgressView() }
            }
            .frame(maxWidth: .infinity, maxHeight: .infinity).navigationTitle("Recibo")
            .toolbar { ToolbarItem(placement: .cancellationAction) { Button("Cerrar") { cerrar() } } }
        }
        .frame(minWidth: 320, minHeight: 480).conErrores()
        .task {
            await sesion.intentar { hoja = Self.preparar(try await Cliente.bajar("recibos/\(recibo)")) }
            fallo = hoja == nil
        }
    }
    /// Una foto también se muestra como página, para poder acercarla con los dedos.
    static func preparar(_ d: Data) -> PDFDocument? {
        if d.starts(with: Data("%PDF".utf8)) { return PDFDocument(data: d) }
        let modo: [CFString: Any] = [kCGImageSourceCreateThumbnailFromImageAlways: true, kCGImageSourceCreateThumbnailWithTransform: true, kCGImageSourceThumbnailMaxPixelSize: 3000]
        guard let f = CGImageSourceCreateWithData(d as CFData, nil), let i = CGImageSourceCreateThumbnailAtIndex(f, 0, modo as CFDictionary) else { return nil }
        #if os(iOS)
        let imagen = UIImage(cgImage: i)
        #else
        let imagen = NSImage(cgImage: i, size: NSSize(width: i.width, height: i.height))
        #endif
        guard let p = PDFPage(image: imagen) else { return nil }
        let pdf = PDFDocument(); pdf.insert(p, at: 0)
        return pdf
    }
}

#if os(iOS)
private struct Paginas: UIViewRepresentable {
    let hoja: PDFDocument
    func makeUIView(context: Context) -> PDFView { let v = PDFView(); v.autoScales = true; v.document = hoja; return v }
    func updateUIView(_ v: PDFView, context: Context) {}
}
#else
private struct Paginas: NSViewRepresentable {
    let hoja: PDFDocument
    func makeNSView(context: Context) -> PDFView { let v = PDFView(); v.autoScales = true; v.document = hoja; return v }
    func updateNSView(_ v: PDFView, context: Context) {}
}
#endif

struct ListaAvisos: View {
    @EnvironmentObject var sesion: Sesion
    @Environment(\.dismiss) private var cerrar
    @Binding var abrir: Sesion.Abierto?
    var body: some View {
        NavigationStack {
            List {
                if sesion.avisos.isEmpty { Text("No tiene avisos.").foregroundStyle(.secondary) }
                ForEach(sesion.avisos) { a in
                    Button { if let r = a.ref, let c = a.clase { abrir = .init(tabla: c == "pago" ? "pagos" : "eventos", numero: r) }; cerrar() } label: {
                        VStack(alignment: .leading, spacing: 2) {
                            Text(a.titulo).fontWeight(a.leido == 0 ? .bold : .regular)
                            Text(a.texto).font(.subheadline).foregroundStyle(.secondary)
                        }.frame(maxWidth: .infinity, alignment: .leading).contentShape(.rect)
                    }.buttonStyle(.plain)
                }
            }
            .navigationTitle("Avisos")
            .toolbar { ToolbarItem(placement: .cancellationAction) { Button("Cerrar") { cerrar() } } }
        }
        .frame(minWidth: 320, minHeight: 420).conErrores()
        .task {
            await sesion.leerAvisos()
            // Quedan marcados en el servidor; aquí siguen en negrita hasta cerrar la lista.
            let _: Vacio? = try? await Cliente.pedir("POST", "avisos/leidos", [:])
        }
        .onDisappear { Task { await sesion.leerAvisos() } }
    }
}
