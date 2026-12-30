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
    let pendiente: PorRevisar?
    let ficha: Ficha? // lo ya guardado, cuando se edita
    let dia: String? // en algo que se repite, la fecha que se tocó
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
    @State private var notas = ""
    @State private var conHasta = false
    @State private var hasta = Date.now.addingTimeInterval(365 * 86400)
    @State private var listo = false
    @State private var borrar = false
    @State private var viendo = false

    /// Lo guardado se pone aquí y no al aparecer: si no, mover la fecha correría también la hora en que termina.
    init(hoja: Hoja, pendiente: PorRevisar? = nil, ficha: Ficha? = nil, dia: String? = nil) {
        self.hoja = hoja; self.pendiente = pendiente; self.ficha = ficha; self.dia = dia
        guard let f = ficha else { return }
        _texto = State(initialValue: f.titulo ?? f.nombre ?? f.cliente ?? f.texto ?? "")
        _detalle = State(initialValue: f.detalle ?? f.lugar ?? "")
        _monto = State(initialValue: f.monto.map(Formato.numero) ?? "")
        _moneda = State(initialValue: f.moneda ?? "CRC")
        _categoria = State(initialValue: f.categoria ?? "Otros")
        _metodo = State(initialValue: f.metodo ?? "Transferencia")
        if let i = f.inicio { _fecha = State(initialValue: Formato.momento(i)); _fin = State(initialValue: Formato.momento(f.fin ?? i)) }
        else if let d = f.proximo ?? f.vence ?? f.fecha { _fecha = State(initialValue: Formato.dia(d)) }
        _compartido = State(initialValue: f.compartido == 1)
        _todoDia = State(initialValue: f.todo_dia == 1)
        _variable = State(initialValue: f.variable == 1)
        _repite = State(initialValue: f.repeticion ?? "unico")
        _cuotas = State(initialValue: f.cuotas.map(String.init) ?? "")
        _recordar = State(initialValue: f.recordar ?? -1)
        _recordar2 = State(initialValue: f.recordar2 ?? -1)
        _avisar = State(initialValue: f.avisar ?? "todos")
        _para = State(initialValue: f.para ?? 0)
        _reservar = State(initialValue: f.ocupado == 1)
        _notas = State(initialValue: f.notas ?? "")
        if let h = f.hasta { _conHasta = State(initialValue: true); _hasta = State(initialValue: Formato.dia(h)) }
        _recibo = State(initialValue: f.recibo_id.map { ReciboSubido(id: $0, nombre: "") })
    }
    private var esMio: Bool { ficha == nil || ficha?.usuario_id == sesion.yo?.id }
    var body: some View {
        NavigationStack {
            Form {
                switch hoja {
                case .recibo: Text("Guárdelo ahora y anote el gasto después.").foregroundStyle(.secondary); CampoRecibo(recibo: $recibo, pendiente: true)
                case .apunte: TextField("Apunte", text: $texto, axis: .vertical).lineLimit(4...10)
                case .gasto, .ingreso: if let leyenda { Text(leyenda).foregroundStyle(.secondary) }; campoMonto; TextField("Detalle", text: $detalle); campoCategoria(hoja.rawValue); DatePicker("Fecha", selection: $fecha, displayedComponents: .date); campoCompartir; if pendiente == nil { CampoRecibo(recibo: $recibo, pendiente: false, leido: proponer) } else { Section { Button("Ver recibo", systemImage: "doc.viewfinder") { viendo = true } } }
                case .negocio: campoMonto; TextField("Cliente", text: $texto); TextField("Detalle", text: $detalle); Picker("Cómo le pagaron", selection: $metodo) { ForEach(sesion.yo?.metodos ?? [], id: \.self) { Text($0) } }; DatePicker("Fecha", selection: $fecha, displayedComponents: .date); CampoRecibo(recibo: $recibo, pendiente: false)
                case .evento:
                    TextField("Título", text: $texto); Toggle("Todo el día", isOn: $todoDia)
                    DatePicker("Empieza", selection: $fecha, displayedComponents: todoDia ? .date : [.date, .hourAndMinute]); DatePicker("Termina", selection: $fin, in: fecha..., displayedComponents: todoDia ? .date : [.date, .hourAndMinute])
                    TextField("Lugar", text: $detalle); campoRepite; campoHasta
                    campoRecordar([(-1, "Sin recordatorio"), (0, "A la hora"), (10, "10 minutos antes"), (30, "30 minutos antes"), (60, "1 hora antes"), (1440, "1 día antes"), (10080, "1 semana antes")])
                    campoCompartir
                    if let h = sesion.yo?.hogar, !h.isEmpty {
                        if compartido { Picker("Para quién", selection: $para) { Text("Para los dos").tag(0); Text("Para mí").tag(sesion.yo?.id ?? -1); ForEach(h, id: \.id) { Text("Para \($0.nombre)").tag($0.id) } }; campoAvisar }
                        else if esMio { Toggle("Que \(h.map(\.nombre).joined(separator: " y ")) vea solo “ocupado”", isOn: $reservar) }
                    }
                    TextField("Notas", text: $notas, axis: .vertical).lineLimit(2...8)
                case .pago:
                    TextField("Qué hay que pagar", text: $texto); campoMonto; DatePicker(ficha == nil ? "Vence" : "Próximo vencimiento", selection: $fecha, displayedComponents: .date); campoRepite
                    if repite != "unico" { TextField("Cuántas cuotas (opcional)", text: $cuotas) }
                    campoHasta
                    Toggle("El monto cambia cada vez", isOn: $variable); campoCategoria("gasto")
                    campoRecordar([(-1, "Sin recordatorio"), (0, "El mismo día"), (1, "1 día antes"), (3, "3 días antes"), (7, "1 semana antes")])
                    campoCompartir
                    if compartido { campoAvisar }
                }
                if let ficha { opciones(ficha) }
            }
            .formStyle(.grouped).navigationTitle(ficha == nil ? hoja.nombre : "Editar \(["negocio": "entrada", "pago": "pago"][hoja.rawValue] ?? hoja.nombre.lowercased())")
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button("Cancelar") { cerrar() } }
                ToolbarItem(placement: .confirmationAction) { Button("Guardar") { guardar() }.disabled(ocupado || hoja == .recibo && recibo == nil) }
            }
        }
        .frame(minWidth: 320, minHeight: 420).conErrores()
        .sheet(isPresented: $viendo) { if let recibo { VerRecibo(recibo: recibo.id) } }
        .onAppear {
            guard ficha == nil, !listo else { return }
            listo = true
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
    private func campoCategoria(_ t: String) -> some View {
        let l = sesion.yo?.categorias[t] ?? ["Otros"]
        return Picker("Categoría", selection: $categoria) { ForEach(l.contains(categoria) || categoria.isEmpty ? l : [categoria] + l, id: \.self) { Text($0) } }
    }
    private var campoRepite: some View { Picker("Se repite", selection: $repite) { ForEach(repeticiones, id: \.0) { Text($0.1).tag($0.0) } } }
    @ViewBuilder private var campoHasta: some View {
        if repite != "unico" {
            Toggle("Dejar de repetir en una fecha", isOn: $conHasta)
            if conHasta { DatePicker("Repetir hasta", selection: $hasta, in: fecha..., displayedComponents: .date) }
        }
    }
    private var dueno: String { sesion.yo?.hogar.first { $0.id == ficha?.usuario_id }?.nombre ?? "su pareja" }
    /// Lo que solo tiene sentido con algo ya guardado: una sola fecha de las que se repiten, y borrar.
    @ViewBuilder private func opciones(_ f: Ficha) -> some View {
        if let dia, let r = f.repeticion, r != "unico" {
            Section {
                if hoja == .pago { Button("Saltar solo el del \(Formato.bonita(dia, "dMMM").lowercased())") { mandar("POST", "pagos/\(f.id)/saltar", ["fecha": dia]) } }
                else if esMio { Button("Borrar solo el del \(Formato.bonita(dia, "dMMM").lowercased())", role: .destructive) { mandar("DELETE", "eventos/\(f.id)?fecha=\(dia)") } }
            } footer: { Text("Los demás cambios se aplican a todas las repeticiones.") }
        }
        if esMio {
            Section {
                Button("Borrar", role: .destructive) { borrar = true }
                    .confirmationDialog(f.repeticion ?? "unico" == "unico" ? "¿Borrar de verdad?" : "¿Borrar todas las repeticiones?", isPresented: $borrar, titleVisibility: .visible) {
                        Button("Borrar", role: .destructive) { mandar("DELETE", "\(tabla)/\(f.id)") }
                    }
            }
        }
    }
    private var tabla: String {
        switch hoja {
        case .evento: return "eventos"
        case .pago: return "pagos"
        case .negocio: return "negocio"
        case .apunte: return "notas"
        default: return "movimientos"
        }
    }
    private func mandar(_ metodo: String, _ ruta: String, _ cuerpo: [String: Any]? = nil) {
        ocupado = true
        Task { if await sesion.cambio({ let _: Vacio = try await Cliente.pedir(metodo, ruta, cuerpo) }) { cerrar() }; ocupado = false }
    }
    @ViewBuilder private var campoCompartir: some View { if !esMio { Text("Lo comparte \(dueno).").foregroundStyle(.secondary) } else if let h = sesion.yo?.hogar, !h.isEmpty { Toggle("Compartir con \(h.map(\.nombre).joined(separator: " y "))", isOn: $compartido) } }

    private func campoRecordar(_ l: [(Int, String)]) -> some View {
        Group {
            Picker("Recordarme", selection: $recordar) { ForEach(l, id: \.0) { Text($0.1).tag($0.0) } }
            Picker("Y otra vez", selection: $recordar2) { ForEach(l, id: \.0) { Text($0.1).tag($0.0) } }
        }
    }
    private var campoAvisar: some View {
        // "yo" es siempre quien lo creó.
        let otros = (sesion.yo?.hogar ?? []).map(\.nombre).joined(separator: " y ")
        return Picker("A quién avisar", selection: $avisar) { Text("A los dos").tag("todos"); Text(esMio ? "Solo a mí" : "Solo a \(dueno)").tag("yo"); Text(esMio ? "Solo a \(otros)" : "Solo a mí").tag("otro") }
    }
    /// Llena solo lo que la persona no ha escrito.
    private func proponer(_ s: Sugerido) {
        guard ficha == nil, hoja == .gasto, s.monto != nil || s.comercio != nil else { return }
        if monto.isEmpty, let m = s.monto { monto = Formato.numero(m); if let x = s.moneda { moneda = x } }
        if detalle.isEmpty, let c = s.comercio { detalle = c }
        if let f = s.fecha { fecha = Formato.dia(f) }
        if let c = s.categoria, sesion.yo?.categorias["gasto"]?.contains(c) == true { categoria = c }
        leyenda = s.dudoso ? "La suma del recibo no calza. Revise bien el monto." : "Estos datos se leyeron del recibo. Revíselos antes de guardar."
    }

    /// Al editar, lo que se quita hay que mandarlo vacío; si no, el servidor deja lo anterior.
    private func oNada(_ v: Any?) -> Any { v ?? NSNull() }
    private func guardar() {
        if hoja == .recibo { sesion.cambios += 1; return cerrar() }
        var c: [String: Any] = [:]
        if [.gasto, .ingreso, .negocio, .pago].contains(hoja) {
            guard let m = Formato.leerMonto(monto) else { sesion.error = "Escriba un monto válido, por ejemplo 12500"; return }
            c["monto"] = m; c["moneda"] = moneda
        }
        let fechaDia = Formato.fecha(fecha)
        if hoja == .evento || hoja == .pago {
            c["repeticion"] = repite; c["avisar"] = avisar
            c["recordar"] = oNada(recordar < 0 ? nil : recordar); c["recordar2"] = oNada(recordar2 < 0 ? nil : recordar2)
            c["hasta"] = oNada(conHasta && repite != "unico" ? Formato.fecha(max(hasta, fecha)) : nil)
        }
        if esMio && [.gasto, .ingreso, .evento, .pago].contains(hoja) { c["compartido"] = compartido }
        switch hoja {
        case .gasto, .ingreso: c["tipo"] = hoja.rawValue; c["detalle"] = detalle; c["categoria"] = categoria; c["fecha"] = fechaDia
        case .negocio: c["cliente"] = texto; c["detalle"] = detalle; c["metodo"] = metodo; c["fecha"] = fechaDia
        case .evento:
            c["titulo"] = texto; c["lugar"] = detalle; c["notas"] = notas; c["todo_dia"] = todoDia
            c["inicio"] = todoDia ? "\(fechaDia)T00:00" : Formato.fechaHora(fecha); c["fin"] = todoDia ? "\(Formato.fecha(fin))T00:00" : Formato.fechaHora(fin)
            if compartido { c["para"] = oNada(para > 0 ? para : nil) } else if esMio { c["ocupado"] = reservar }
        case .pago:
            c["nombre"] = texto; c["categoria"] = categoria; c["variable"] = variable
            // La fecha base solo se mueve si la persona la cambió; si no, un pago del 31 quedaría en 28 después de febrero.
            if ficha == nil || fechaDia != ficha?.proximo { c["vence"] = fechaDia }
            let escritas = cuotas.trimmingCharacters(in: .whitespaces)
            if repite == "unico" || escritas.isEmpty { c["cuotas"] = NSNull() } else if let n = Int(escritas), n > 0 { c["cuotas"] = n } else { sesion.error = "Escriba cuántas cuotas son, por ejemplo 12"; return }
        default: c["texto"] = texto
        }
        if let recibo { c["recibo_id"] = recibo.id }
        if let ficha { mandar("PATCH", "\(tabla)/\(ficha.id)", c) } else { mandar("POST", tabla, c) }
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
    @State private var viendo = false
    var body: some View {
        Section("Recibo") {
            #if os(iOS)
            if VNDocumentCameraViewController.isSupported { Button("Escanear con la cámara", systemImage: "doc.viewfinder") { escaner = true } }
            #endif
            PhotosPicker("Elegir foto o captura", selection: $foto, matching: .images)
            Button("Elegir PDF o archivo", systemImage: "folder") { archivo = true }
            if subiendo { ProgressView("Subiendo y leyendo…") } else if let recibo { Label(recibo.nombre.isEmpty ? "Ya tiene un recibo. Si sube otro, lo reemplaza." : "Listo: \(recibo.nombre)", systemImage: "checkmark.circle.fill").foregroundStyle(Color.hoja)
                Button("Ver recibo", systemImage: "eye") { viendo = true }
                    .sheet(isPresented: $viendo) { VerRecibo(recibo: recibo.id) } // en la Section se repetiría por fila y cerraría el formulario
            }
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
