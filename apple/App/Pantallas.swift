import SwiftUI

enum Hoja: String, Identifiable, CaseIterable {
    case recibo, gasto, ingreso, evento, pago, negocio, apunte
    var id: String { rawValue }
    var nombre: String { ["recibo": "Recibo para revisar", "gasto": "Gasto", "ingreso": "Ingreso", "evento": "Evento", "pago": "Pago por hacer", "negocio": "Entrada del negocio", "apunte": "Apunte"][rawValue]! }
    var icono: String { ["recibo": "doc.viewfinder", "gasto": "arrow.up.circle", "ingreso": "arrow.down.circle", "evento": "calendar", "pago": "repeat", "negocio": "briefcase", "apunte": "note.text"][rawValue]! }
}

struct Principal: View {
    @EnvironmentObject var sesion: Sesion
    @State private var hoja: Hoja?
    @State private var ajustes = false
    @State private var campana = false
    @State private var porAbrir: Sesion.Abierto?
    @State private var comprobante: Sesion.Pagado?
    var body: some View {
        TabView {
            pestana("Inicio", "house") { VistaInicio() }
            pestana("Agenda", "calendar") { VistaAgenda() }
            pestana("Finanzas", "creditcard") { VistaFinanzas() }
            pestana("Negocio", "briefcase") { VistaNegocio() }
            pestana("Apuntes", "note.text") { VistaApuntes() }
        }
        .sheet(item: $hoja) { Formulario(hoja: $0) }
        .sheet(isPresented: $ajustes) { Ajustes() }
        .sheet(item: $comprobante) { Comprobante(movimiento: $0.id) }
        .sheet(item: $sesion.abierto) { Editar(abierto: $0) }
        .sheet(item: $sesion.viendo) { VerRecibo(recibo: $0.id) }
        .sheet(isPresented: $campana, onDismiss: { if let p = porAbrir { porAbrir = nil; sesion.abierto = p } }) { ListaAvisos(abrir: $porAbrir) }
        .alert("Pagado", isPresented: Binding(get: { sesion.pagado != nil }, set: { if !$0 { sesion.pagado = nil } }), presenting: sesion.pagado) { p in
            Button("Adjuntar comprobante") { comprobante = p }
            Button("Ahora no", role: .cancel) {}
        } message: { _ in Text("Ya está en sus gastos.") }
    }
    private func pestana<V: View>(_ nombre: String, _ icono: String, @ViewBuilder _ v: () -> V) -> some View {
        NavigationStack {
            v().navigationTitle(nombre).toolbar {
                Menu { ForEach(Hoja.allCases) { h in Button(h.nombre, systemImage: h.icono) { hoja = h } } } label: { Label("Agregar", systemImage: "plus.circle.fill") }
                Button("Avisos", systemImage: sesion.avisos.contains { $0.leido == 0 } ? "bell.badge" : "bell") { campana = true }
                Button("Ajustes", systemImage: "gearshape") { ajustes = true }
            }
        }.tabItem { Label(nombre, systemImage: icono) }
    }
}

/// Carga datos al aparecer, al deslizar hacia abajo y cada vez que algo cambia.
struct Cargador<T: Decodable, V: View>: View {
    @EnvironmentObject var sesion: Sesion
    let ruta: String
    @ViewBuilder let vista: (T) -> V
    @State private var datos: T?
    var body: some View {
        List { if let datos { vista(datos) } else { ProgressView().frame(maxWidth: .infinity) } }
            .refreshable { await cargar() }
            .task(id: "\(ruta)#\(sesion.cambios)") { await cargar() }
    }
    private func cargar() async { await sesion.intentar { let d: T = try await Cliente.pedir("GET", ruta); try Task.checkCancellation(); datos = d } }
}

struct Renglon: View {
    @EnvironmentObject var sesion: Sesion
    let item: Item
    var conFecha = false
    @State private var preguntar = false
    @State private var monto = ""
    var body: some View {
        HStack(spacing: 12) {
            Button(action: abrir) { HStack(spacing: 12) {
            if sesion.yo?.hogar.isEmpty == false { RoundedRectangle(cornerRadius: 2).fill(item.color == "ambos" ? Color.arena : item.color == "b" ? .azul : .hoja).frame(width: 4).accessibilityHidden(true) }
            VStack(alignment: .leading, spacing: 2) {
                Text(item.titulo).font(.body.weight(.semibold)).strikethrough(item.pagado == true || item.saltado == true)
                Text(detalle).font(.subheadline).foregroundStyle(item.vencido == true ? Color.red : .secondary)
            }
            Spacer()
            if let m = item.monto, let mo = item.moneda { Text(Formato.monto(m, mo)).font(.body.weight(.bold)).monospacedDigit() }
            }.contentShape(.rect) }.buttonStyle(.plain).accessibilityHint("Abre para editar")
            if item.esPago {
                Button { if !item.pendiente { despagar() } else if item.variable == 1 { monto = "\((item.monto ?? 0) / 100)"; preguntar = true } else { pagar(nil) } } label: {
                    Image(systemName: item.pagado == true ? "checkmark.circle.fill" : "circle").font(.title2).foregroundStyle(item.pagado == true ? Color.hoja : item.vencido == true ? .red : .cafe)
                }.buttonStyle(.borderless).accessibilityLabel(item.pendiente ? "Marcar como pagado" : "Dejar pendiente otra vez")
            }
        }
        .swipeActions {
            let repite = item.repeticion != "unico"
            if item.mio { Borrar(ruta: "\(item.esPago ? "pagos" : "eventos")/\(item.numero)", titulo: repite ? "Borrar todos" : "Borrar") }
            if item.mio && repite && !item.esPago { Borrar(ruta: "eventos/\(item.numero)?fecha=\(item.ocurrencia ?? item.fecha)", titulo: "Solo este", color: .cafe) }
            if item.pendiente && repite { Button("Saltar") { Task { _ = await sesion.cambio { let _: Vacio = try await Cliente.pedir("POST", "pagos/\(item.numero)/saltar", ["fecha": item.fecha]) } } }.tint(.cafe) }
        }
        .alert("¿Cuánto pagó esta vez?", isPresented: $preguntar) {
            TextField("Monto", text: $monto)
            Button("Marcar como pagado") { if let c = Formato.leerMonto(monto) { pagar(c) } else { sesion.error = "Escriba un monto válido, por ejemplo 12500" } }
            Button("Cancelar", role: .cancel) {}
        }
    }
    private func abrir() {
        if item.reservado == true { sesion.error = "Su pareja marcó ese rato como ocupado, sin más detalles."; return }
        sesion.abierto = .init(tabla: item.esPago ? "pagos" : "eventos", numero: item.numero, fecha: item.ocurrencia ?? item.fecha)
    }
    private var detalle: String {
        var p = [conFecha ? Formato.bonita(item.fecha, "dMMM") : item.esPago ? "Pago" : item.hora.map(Formato.hora) ?? item.hora_fin.map { "Hasta \(Formato.hora($0))" } ?? "Todo el día"]
        if item.saltado == true { p.append("Este se saltó") } else if item.vencido == true { p.append("Vencido") }
        if let x = item.para { p.append("Para \(x)") }
        if let l = item.lugar, !l.isEmpty { p.append(l) }
        if let c = item.cuota, let t = item.cuotas { p.append("Cuota \(c) de \(t)") }
        if item.compartido == 1 { p.append(item.mio ? "Compartido" : item.de) }
        return p.joined(separator: " · ")
    }
    private func pagar(_ real: Int?) {
        var c: [String: Any] = ["fecha": item.fecha]; if let real { c["monto"] = real }
        let cuerpo = c
        struct R: Decodable { let movimiento_id: Int }
        Task { _ = await sesion.cambio { let r: R = try await Cliente.pedir("POST", "pagos/\(item.numero)/pagar", cuerpo); sesion.pagado = .init(id: r.movimiento_id) } }
    }
    private func despagar() { Task { _ = await sesion.cambio { let _: Vacio = try await Cliente.pedir("DELETE", "pagos/\(item.numero)/pagar?fecha=\(item.fecha)") } } }
}

struct VistaInicio: View {
    @EnvironmentObject var sesion: Sesion
    var body: some View {
        Cargador<Inicio, _>(ruta: "inicio") { d in
            Section {
                VStack(alignment: .leading, spacing: 12) {
                    Text("Sus próximos 8 días").font(.headline)
                    HStack(spacing: 4) {
                        ForEach(d.dias) { x in
                            VStack(spacing: 2) {
                                Text(x.fecha == d.hoy ? "Hoy" : Formato.bonita(x.fecha, "EEE")).font(.caption).lineLimit(1).minimumScaleFactor(0.7)
                                Text(String(Int(x.fecha.suffix(2)) ?? 0)).font(.title3.bold())
                                HStack(spacing: 3) {
                                    Circle().fill(x.fecha == d.hoy ? Color.noche : .menta).frame(width: 6).opacity(x.items.contains { !$0.esPago } ? 1 : 0)
                                    Circle().fill(x.fecha == d.hoy ? Color.cafe : .arena).frame(width: 6).opacity(x.items.contains { $0.pendiente } ? 1 : 0)
                                }.frame(height: 6)
                            }
                            .frame(maxWidth: .infinity).padding(.vertical, 8)
                            .foregroundStyle(x.fecha == d.hoy ? Color.noche : .crema)
                            .background(x.fecha == d.hoy ? Color.menta : .white.opacity(0.08), in: .rect(cornerRadius: 10))
                            .accessibilityElement(children: .ignore).accessibilityLabel("\(Formato.bonita(x.fecha)): \(x.items.count) anotaciones")
                        }
                    }
                    if !d.por_pagar.isEmpty { Text("Por pagar: " + Formato.plata(d.por_pagar)).foregroundStyle(Color.arena) }
                }.padding(.vertical, 8).foregroundStyle(Color.crema)
            }.listRowBackground(Color.noche)
            if d.por_revisar > 0 { Label("Recibos por revisar: \(d.por_revisar)", systemImage: "doc.viewfinder").foregroundStyle(Color.cafe) }
            if !d.atrasados.isEmpty { Section("Pagos atrasados") { ForEach(d.atrasados) { Renglon(item: $0, conFecha: true) } } }
            ForEach(d.dias.filter { !$0.items.isEmpty }) { x in Section(x.fecha == d.hoy ? "Hoy" : Formato.bonita(x.fecha)) { ForEach(x.items) { Renglon(item: $0) } } }
            if d.dias.allSatisfy({ $0.items.isEmpty }) { Text("No tiene nada en los próximos 8 días.").foregroundStyle(.secondary) }
            Section("Usted este mes") {
                Resumen(totales: d.mes, enUna: d.mes_en_una)
                if let p = d.por_pagar_mes, !p.isEmpty { LabeledContent("Falta pagar este mes", value: Formato.plata(p)) }
            }
        }
    }
}

struct Resumen: View {
    let totales: [String: Totales]
    var juntas = false
    var enUna: EnUna? = nil
    var body: some View {
        if totales.isEmpty { Text("Sin movimientos.").foregroundStyle(.secondary) }
        ForEach(totales.sorted { $0.key < $1.key }, id: \.key) { m, t in
            if juntas && t.ingresos == 0 { LabeledContent("Gastaron juntos", value: Formato.monto(t.gastos, m)).bold() } else {
                LabeledContent("Entró", value: Formato.monto(t.ingresos, m))
                LabeledContent("Salió", value: Formato.monto(t.gastos, m))
                LabeledContent(t.ingresos >= t.gastos ? "Queda" : "Faltó", value: Formato.monto(abs(t.ingresos - t.gastos), m)).bold()
            }
        }
        if let u = enUna { Text("Todo en \(u.moneda == "USD" ? "dólares" : "colones"): entró \(Formato.monto(u.ingresos, u.moneda)), salió \(Formato.monto(u.gastos, u.moneda))").font(.subheadline).foregroundStyle(.secondary) }
    }
}

struct VistaAgenda: View {
    @EnvironmentObject var sesion: Sesion
    @State private var dia = Date.now
    struct R: Decodable { let items: [Item] }
    var body: some View {
        let f = Formato.fecha(dia)
        VStack(spacing: 0) {
            DatePicker("Día", selection: $dia, displayedComponents: .date).datePickerStyle(.graphical).padding(.horizontal)
            Cargador<R, _>(ruta: "agenda?desde=\(f)&hasta=\(f)") { r in
                Section(Formato.bonita(f)) {
                    if r.items.isEmpty { Text("Día libre.").foregroundStyle(.secondary) }
                    ForEach(r.items) { Renglon(item: $0) }
                }
            }
        }
    }
}

struct Borrar: View {
    @EnvironmentObject var sesion: Sesion
    let ruta: String
    var titulo = "Borrar"
    var color = Color.red
    // Sin role: .destructive: iOS quitaría la fila antes que la lista se recargue, y la app se cierra.
    var body: some View { Button(titulo) { Task { _ = await sesion.cambio { let _: Vacio = try await Cliente.pedir("DELETE", ruta) } } }.tint(color) }
}

struct VistaFinanzas: View {
    @EnvironmentObject var sesion: Sesion
    @State private var anotar: PorRevisar?
    @State private var ambito = "mias"
    @State private var mes = Date.now
    var body: some View {
        VStack(spacing: 8) {
            Picker("Ver", selection: $ambito) { Text("Solo mías").tag("mias"); Text("Compartidas").tag("compartidas"); if let p = sesion.yo?.hogar.first(where: { ($0.privacidad ?? "nada") != "nada" }) { Text("De \(p.nombre)").tag("pareja") } }.pickerStyle(.segmented).padding(.horizontal)
            Cambiar(texto: Formato.bonita(Formato.fecha(mes), "MMMMyyyy")) { mes = Calendar.current.date(byAdding: .month, value: $0, to: mes) ?? mes }
            Cargador<Finanzas, _>(ruta: "finanzas?mes=\(Formato.fecha(mes).prefix(7))&ambito=\(ambito)") { d in
                if let l = d.por_revisar, !l.isEmpty {
                    Section("Recibos por revisar") {
                        ForEach(l) { r in
                            Button { anotar = r } label: {
                                LabeledContent { if let m = r.sugerido?.monto { Text(Formato.monto(m, r.sugerido?.moneda ?? sesion.yo?.moneda ?? "CRC")).bold() } } label: { Label(r.sugerido?.comercio ?? r.nombre, systemImage: "doc.viewfinder") }
                            }.swipeActions { Borrar(ruta: "recibos/\(r.id)", titulo: "Descartar") }
                        }
                    }
                }
                Section {
                    Resumen(totales: d.totales, juntas: ambito == "compartidas", enUna: d.en_una)
                    if d.negocio_sumado == true { Text("Incluye lo que entró al negocio.").font(.subheadline).foregroundStyle(.secondary) }
                    if d.solo_totales == true { Text("Comparte solo los totales.").font(.subheadline).foregroundStyle(.secondary) }
                }
                if !d.personas.isEmpty { Section("Quién pagó") { grupos(d.personas) } }
                if !d.categorias.isEmpty { Section("En qué se fue") { grupos(d.categorias) } }
                Section("Movimientos") {
                    ForEach(d.movimientos) { m in
                        HStack {
                            Button {
                                if ambito == "pareja" { sesion.error = "Solo quien lo anotó puede abrirlo." } else { sesion.abierto = .init(tabla: "movimientos", numero: m.id) }
                            } label: {
                                HStack {
                                    Image(systemName: m.tipo == "gasto" ? "arrow.up.circle" : "arrow.down.circle").foregroundStyle(m.tipo == "gasto" ? Color.cafe : .hoja)
                                    VStack(alignment: .leading) { Text(m.detalle.isEmpty ? m.categoria : m.detalle); Text("\(Formato.bonita(m.fecha, "dMMM")) · \(m.categoria)\(m.mio ? "" : " · \(m.de)")").font(.subheadline).foregroundStyle(.secondary) }
                                    Spacer()
                                    Text(Formato.monto(m.monto, m.moneda)).bold().monospacedDigit()
                                }.contentShape(.rect)
                            }.buttonStyle(.plain)
                            BotonRecibo(recibo: m.recibo_id)
                        }.swipeActions { if m.mio { Borrar(ruta: "movimientos/\(m.id)") } }
                    }
                }
            }
        }
        .sheet(item: $anotar) { Formulario(hoja: .gasto, pendiente: $0) }
    }
    private func grupos(_ l: [Grupo]) -> some View { ForEach(Array(l.enumerated()), id: \.offset) { _, g in LabeledContent(g.nombre, value: Formato.monto(g.monto, g.moneda)) } }
}

struct Cambiar: View {
    let texto: String
    let mover: (Int) -> Void
    var body: some View {
        HStack {
            Button("Anterior", systemImage: "chevron.left") { mover(-1) }
            Text(texto).font(.headline).frame(minWidth: 160)
            Button("Siguiente", systemImage: "chevron.right") { mover(1) }
        }.labelStyle(.iconOnly).buttonStyle(.borderless)
    }
}

struct VistaNegocio: View {
    @EnvironmentObject var sesion: Sesion
    @State private var anio = Calendar.current.component(.year, from: .now)
    var body: some View {
        VStack(spacing: 8) {
            Cambiar(texto: String(anio)) { anio += $0 }
            Cargador<Negocio, _>(ruta: "negocio?anio=\(anio)") { d in
                Section { ForEach(d.meses.sorted { $0.key < $1.key }, id: \.key) { m, v in LabeledContent("Total \(String(anio))", value: Formato.monto(v.reduce(0, +), m)).font(.title3.bold()) }; trimestre(d); if let u = d.en_una { LabeledContent("Todo en \(u.moneda == "USD" ? "dólares" : "colones")", value: Formato.monto(u.ingresos, u.moneda)) }; Text("Solo entradas. Nadie más las ve.").foregroundStyle(.secondary) }
                Section("Entradas") {
                    ForEach(d.ingresos) { i in
                        HStack {
                            Button { sesion.abierto = .init(tabla: "negocio", numero: i.id) } label: {
                                HStack { VStack(alignment: .leading) { Text(i.cliente.isEmpty ? "Entrada" : i.cliente); Text("\(Formato.bonita(i.fecha, "dMMM")) · \(i.metodo)").font(.subheadline).foregroundStyle(.secondary) }; Spacer(); Text(Formato.monto(i.monto, i.moneda)).bold().monospacedDigit() }.contentShape(.rect)
                            }.buttonStyle(.plain)
                            BotonRecibo(recibo: i.recibo_id)
                        }
                            .swipeActions { Borrar(ruta: "negocio/\(i.id)") }
                    }
                }
            }
        }
    }
}

private extension VistaNegocio {
    @ViewBuilder func trimestre(_ d: Negocio) -> some View {
        let hoy = Calendar.current.dateComponents([.year, .month], from: .now), mes = (hoy.month ?? 1) - 1, primero = mes - mes % 3
        if anio == hoy.year {
            ForEach(d.meses.filter { $0.value.count == 12 }.sorted { $0.key < $1.key }, id: \.key) { m, v in
                LabeledContent("Este mes", value: Formato.monto(v[mes], m))
                LabeledContent("Este trimestre", value: Formato.monto(v[primero..<primero + 3].reduce(0, +), m))
            }
        }
    }
}

struct VistaApuntes: View {
    @EnvironmentObject var sesion: Sesion
    struct R: Decodable { let notas: [Nota] }
    var body: some View {
        Cargador<R, _>(ruta: "notas") { r in
            if r.notas.isEmpty { Text("Todavía no hay apuntes.").foregroundStyle(.secondary) }
            ForEach(r.notas) { n in
                HStack(alignment: .firstTextBaseline) {
                    Button { Task { _ = await sesion.cambio { let _: Vacio = try await Cliente.pedir("PATCH", "notas/\(n.id)", ["hecha": n.hecha == 0]) } } } label: {
                        Image(systemName: n.hecha == 1 ? "checkmark.circle.fill" : "circle").font(.title3)
                    }.buttonStyle(.borderless).accessibilityLabel(n.hecha == 1 ? "Dejar pendiente otra vez" : "Marcar como hecho")
                    Button { sesion.abierto = .init(tabla: "notas", numero: n.id) } label: {
                        Text(n.texto).strikethrough(n.hecha == 1).foregroundStyle(n.hecha == 1 ? .secondary : .primary).frame(maxWidth: .infinity, alignment: .leading).contentShape(.rect)
                    }.buttonStyle(.plain).accessibilityHint("Abre para editar")
                }.swipeActions { Borrar(ruta: "notas/\(n.id)") }
            }
        }
    }
}
