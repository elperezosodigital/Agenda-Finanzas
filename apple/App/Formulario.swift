import SwiftUI
import PhotosUI
import PDFKit
import UniformTypeIdentifiers
#if os(iOS)
import VisionKit
#endif

private let repeticiones = [("unico", "Una sola vez"), ("diario", "Cada día"), ("semanal", "Cada semana"), ("catorcenal", "Cada 2 semanas"), ("quincenal", "Cada quincena"), ("mensual", "Cada mes"), ("anual", "Cada año")]

struct Formulario: View {
    @EnvironmentObject var sesion: Sesion
    @Environment(\.dismiss) private var cerrar
    let hoja: Hoja
    var pendiente: PorRevisar? = nil
    @State private var texto = ""
    @State private var detalle = ""
    @State private var monto = ""
    @State private var moneda = ""
    @State private var categoria = ""
    @State private var metodo = "Transferencia"
    @State private var fecha = Date.now
    @State private var fin = Date.now.addingTimeInterval(3600)
    @State private var compartido = false
    @State private var todoDia = false
    @State private var variable = false
    @State private var ocupado = false
    @State private var repite = "unico"
    @State private var cuotas = ""
    @State private var recordar = -1
    @State private var recordar2 = -1
    @State private var avisar = "todos"
    @State private var para = 0
    @State private var reservar = false
    @State private var leyenda: String?
    @State private var recibo: ReciboSubido?
    var body: some View {
        NavigationStack {
            Form {
                switch hoja {
                case .recibo: Text("Guárdelo ahora y anote el gasto después.").foregroundStyle(.secondary); CampoRecibo(recibo: $recibo, pendiente: true)
                case .apunte: TextField("Apunte", text: $texto, axis: .vertical).lineLimit(4...10)
                case .gasto, .ingreso: if let leyenda { Text(leyenda).foregroundStyle(.secondary) }; campoMonto; TextField("Detalle", text: $detalle); campoCategoria(hoja.rawValue); DatePicker("Fecha", selection: $fecha, displayedComponents: .date); campoCompartir; if pendiente == nil { CampoRecibo(recibo: $recibo, pendiente: false, leido: proponer) }
                case .negocio: campoMonto; TextField("Cliente", text: $texto); TextField("Detalle", text: $detalle); Picker("Cómo le pagaron", selection: $metodo) { ForEach(sesion.yo?.metodos ?? [], id: \.self) { Text($0) } }; DatePicker("Fecha", selection: $fecha, displayedComponents: .date); CampoRecibo(recibo: $recibo, pendiente: false)
                case .evento:
                    TextField("Título", text: $texto); Toggle("Todo el día", isOn: $todoDia)
                    DatePicker("Empieza", selection: $fecha, displayedComponents: todoDia ? .date : [.date, .hourAndMinute]); DatePicker("Termina", selection: $fin, in: fecha..., displayedComponents: todoDia ? .date : [.date, .hourAndMinute])
                    TextField("Lugar", text: $detalle); campoRepite
                    campoRecordar([(-1, "Sin recordatorio"), (0, "A la hora"), (10, "10 minutos antes"), (30, "30 minutos antes"), (60, "1 hora antes"), (1440, "1 día antes"), (10080, "1 semana antes")])
                    campoCompartir
                    if let h = sesion.yo?.hogar, !h.isEmpty {
                        if compartido { Picker("Para quién", selection: $para) { Text("Para los dos").tag(0); Text("Para mí").tag(sesion.yo?.id ?? -1); ForEach(h, id: \.id) { Text("Para \($0.nombre)").tag($0.id) } }; campoAvisar }
                        else { Toggle("Que \(h.map(\.nombre).joined(separator: " y ")) vea solo “ocupado”", isOn: $reservar) }
                    }
                case .pago:
                    TextField("Qué hay que pagar", text: $texto); campoMonto; DatePicker("Vence", selection: $fecha, displayedComponents: .date); campoRepite
                    if repite != "unico" { TextField("Cuántas cuotas (opcional)", text: $cuotas) }
                    Toggle("El monto cambia cada vez", isOn: $variable); campoCategoria("gasto")
                    campoRecordar([(-1, "Sin recordatorio"), (0, "El mismo día"), (1, "1 día antes"), (3, "3 días antes"), (7, "1 semana antes")])
                    campoCompartir
                    if compartido { campoAvisar }
                }
            }
            .formStyle(.grouped).navigationTitle(hoja.nombre)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button("Cancelar") { cerrar() } }
                ToolbarItem(placement: .confirmationAction) { Button("Guardar") { guardar() }.disabled(ocupado || hoja == .recibo && recibo == nil) }
            }
        }
        .frame(minWidth: 320, minHeight: 420)
        .onAppear {
            moneda = sesion.yo?.moneda ?? "CRC"; categoria = sesion.yo?.categorias[hoja == .ingreso ? "ingreso" : "gasto"]?.first ?? "Otros"
            if hoja == .pago { repite = "mensual"; recordar = 3; recordar2 = 0; categoria = "Servicios" }; if hoja == .evento { recordar = 60 }
            if let p = pendiente { recibo = ReciboSubido(id: p.id, nombre: p.nombre); if let s = p.sugerido { proponer(s) } }
        }
        .task { // un recibo subido desde la web todavía no se ha leído
            guard let p = pendiente, p.sugerido == nil else { return }
            leyenda = "Leyendo el recibo…"
            let s = try? await Lector.proponer(p.id, Cliente.bajar("recibos/\(p.id)"))
            leyenda = nil; if let s { proponer(s) }
        }
        .onChange(of: fecha) { antes, ahora in fin = fin.addingTimeInterval(ahora.timeIntervalSince(antes)) }
    }
    private var campoMonto: some View {
        HStack {
            TextField("Monto", text: $monto).font(.title2.bold())
            #if os(iOS)
                .keyboardType(.decimalPad)
            #endif
            Picker("Moneda", selection: $moneda) { Text("₡").tag("CRC"); Text("$").tag("USD") }.labelsHidden().fixedSize()
        }
    }
    private func campoCategoria(_ t: String) -> some View { Picker("Categoría", selection: $categoria) { ForEach(sesion.yo?.categorias[t] ?? ["Otros"], id: \.self) { Text($0) } } }
    private var campoRepite: some View { Picker("Se repite", selection: $repite) { ForEach(repeticiones, id: \.0) { Text($0.1).tag($0.0) } } }
    @ViewBuilder private var campoCompartir: some View { if let h = sesion.yo?.hogar, !h.isEmpty { Toggle("Compartir con \(h.map(\.nombre).joined(separator: " y "))", isOn: $compartido) } }

    private func campoRecordar(_ l: [(Int, String)]) -> some View {
        Group {
            Picker("Recordarme", selection: $recordar) { ForEach(l, id: \.0) { Text($0.1).tag($0.0) } }
            Picker("Y otra vez", selection: $recordar2) { ForEach(l, id: \.0) { Text($0.1).tag($0.0) } }
        }
    }
    private var campoAvisar: some View {
        Picker("A quién avisar", selection: $avisar) { Text("A los dos").tag("todos"); Text("Solo a mí").tag("yo"); Text("Solo a \((sesion.yo?.hogar ?? []).map(\.nombre).joined(separator: " y "))").tag("otro") }
    }
    /// Llena solo lo que la persona no ha escrito.
    private func proponer(_ s: Sugerido) {
        guard hoja == .gasto, s.monto != nil || s.comercio != nil else { return }
        if monto.isEmpty, let m = s.monto { monto = Formato.numero(m); if let x = s.moneda { moneda = x } }
        if detalle.isEmpty, let c = s.comercio { detalle = c }
        if let f = s.fecha { fecha = Formato.dia(f) }
        if let c = s.categoria, sesion.yo?.categorias["gasto"]?.contains(c) == true { categoria = c }
        leyenda = s.dudoso ? "La suma del recibo no calza. Revise bien el monto." : "Estos datos se leyeron del recibo. Revíselos antes de guardar."
    }

    private func guardar() {
        if hoja == .recibo { sesion.cambios += 1; return cerrar() }
        var c: [String: Any] = [:]
        if [.gasto, .ingreso, .negocio, .pago].contains(hoja) {
            guard let m = Formato.leerMonto(monto) else { sesion.error = "Escriba un monto válido, por ejemplo 12500"; return }
            c["monto"] = m; c["moneda"] = moneda
        }
        let dia = Formato.fecha(fecha), ruta: String
        if hoja == .evento || hoja == .pago { c["repeticion"] = repite; c["compartido"] = compartido; if recordar >= 0 { c["recordar"] = recordar }; if recordar2 >= 0 { c["recordar2"] = recordar2 }; c["avisar"] = avisar }
        switch hoja {
        case .gasto, .ingreso: ruta = "movimientos"; c["tipo"] = hoja.rawValue; c["detalle"] = detalle; c["categoria"] = categoria; c["fecha"] = dia; c["compartido"] = compartido
        case .negocio: ruta = "negocio"; c["cliente"] = texto; c["detalle"] = detalle; c["metodo"] = metodo; c["fecha"] = dia
        case .evento: ruta = "eventos"; c["titulo"] = texto; c["lugar"] = detalle; c["todo_dia"] = todoDia; c["inicio"] = todoDia ? "\(dia)T00:00" : Formato.fechaHora(fecha); c["fin"] = todoDia ? "\(Formato.fecha(fin))T00:00" : Formato.fechaHora(fin)
            if compartido { if para > 0 { c["para"] = para } } else { c["ocupado"] = reservar }
        case .pago: ruta = "pagos"; c["nombre"] = texto; c["vence"] = dia; c["categoria"] = categoria; c["variable"] = variable; if repite != "unico", let n = Int(cuotas) { c["cuotas"] = n }
        default: ruta = "notas"; c["texto"] = texto
        }
        if let recibo { c["recibo_id"] = recibo.id }
        ocupado = true
        let cuerpo = c
        Task { if await sesion.cambio({ let _: Vacio = try await Cliente.pedir("POST", ruta, cuerpo) }) { cerrar() }; ocupado = false }
    }
}

struct CampoRecibo: View {
    @EnvironmentObject var sesion: Sesion
    @Binding var recibo: ReciboSubido?
    let pendiente: Bool
    var leido: (Sugerido) -> Void = { _ in }
    @State private var foto: PhotosPickerItem?
    @State private var archivo = false
    @State private var escaner = false
    @State private var subiendo = false
    var body: some View {
        Section("Recibo") {
            #if os(iOS)
            if VNDocumentCameraViewController.isSupported { Button("Escanear con la cámara", systemImage: "doc.viewfinder") { escaner = true } }
            #endif
            PhotosPicker("Elegir foto o captura", selection: $foto, matching: .images)
            Button("Elegir PDF o archivo", systemImage: "folder") { archivo = true }
            if subiendo { ProgressView("Subiendo y leyendo…") } else if let recibo { Label("Listo: \(recibo.nombre)", systemImage: "checkmark.circle.fill").foregroundStyle(Color.hoja) }
        }
        .onChange(of: foto) { _, f in
            guard let f else { return }
            Task { if let d = try? await f.loadTransferable(type: Data.self) { await subir(d, "captura.\(f.supportedContentTypes.first?.preferredFilenameExtension ?? "jpg")") } else { sesion.error = "No se pudo leer la foto" } }
        }
        .fileImporter(isPresented: $archivo, allowedContentTypes: [.pdf, .jpeg, .png, .heic]) { r in
            guard case .success(let u) = r else { return }
            let permiso = u.startAccessingSecurityScopedResource(); defer { if permiso { u.stopAccessingSecurityScopedResource() } }
            if let d = try? Data(contentsOf: u) { Task { await subir(d, u.lastPathComponent) } } else { sesion.error = "No se pudo leer el archivo" }
        }
        #if os(iOS)
        .fullScreenCover(isPresented: $escaner) { Escaner { d in escaner = false; if let d { Task { await subir(d, "recibo.pdf") } } }.ignoresSafeArea() }
        #endif
    }
    private func subir(_ d: Data, _ nombre: String) async {
        subiendo = true
        await sesion.intentar { recibo = try await Cliente.subir(d, nombre: nombre, pendiente: pendiente) }
        // Si no se puede leer, el recibo igual queda guardado.
        if let id = recibo?.id, let s = try? await Lector.proponer(id, d) { leido(s) }
        subiendo = false
    }
}

#if os(iOS)
/// El escáner de documentos de Apple. Junta las páginas en un solo PDF.
struct Escaner: UIViewControllerRepresentable {
    let listo: (Data?) -> Void
    func makeUIViewController(context: Context) -> VNDocumentCameraViewController { let v = VNDocumentCameraViewController(); v.delegate = context.coordinator; return v }
    func updateUIViewController(_ v: VNDocumentCameraViewController, context: Context) {}
    func makeCoordinator() -> Guia { Guia(listo) }
    final class Guia: NSObject, VNDocumentCameraViewControllerDelegate {
        let listo: (Data?) -> Void
        init(_ l: @escaping (Data?) -> Void) { listo = l }
        func documentCameraViewController(_ c: VNDocumentCameraViewController, didFinishWith s: VNDocumentCameraScan) {
            let pdf = PDFDocument()
            for n in 0..<s.pageCount {
                guard let j = s.imageOfPage(at: n).jpegData(compressionQuality: 0.6), let i = UIImage(data: j), let p = PDFPage(image: i) else { continue }
                pdf.insert(p, at: pdf.pageCount)
            }
            listo(pdf.dataRepresentation())
        }
        func documentCameraViewControllerDidCancel(_ c: VNDocumentCameraViewController) { listo(nil) }
        func documentCameraViewController(_ c: VNDocumentCameraViewController, didFailWithError e: Error) { listo(nil) }
    }
}
#endif
