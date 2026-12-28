import SwiftUI

enum Hoja: String, Identifiable, CaseIterable {
    case recibo, gasto, ingreso, evento, pago, negocio, apunte
    var id: String { rawValue }
    var nombre: String { ["recibo": "Recibo para revisar", "gasto": "Gasto", "ingreso": "Ingreso", "evento": "Evento", "pago": "Pago por hacer", "negocio": "Entrada del negocio", "apunte": "Apunte"][rawValue]! }
    var icono: String { ["recibo": "doc.viewfinder", "gasto": "arrow.up.circle", "ingreso": "arrow.down.circle", "evento": "calendar", "pago": "repeat", "negocio": "briefcase", "apunte": "note.text"][rawValue]! }
}

struct Principal: View {
    @State private var hoja: Hoja?
    var body: some View {
        TabView {
            pestana("Inicio", "house") { VistaInicio() }
            pestana("Agenda", "calendar") { VistaAgenda() }
            pestana("Finanzas", "creditcard") { VistaFinanzas() }
            pestana("Negocio", "briefcase") { VistaNegocio() }
            pestana("Apuntes", "note.text") { VistaApuntes() }
        }
        .sheet(item: $hoja) { Formulario(hoja: $0) }
    }
    private func pestana<V: View>(_ nombre: String, _ icono: String, @ViewBuilder _ v: () -> V) -> some View {
        NavigationStack {
            v().navigationTitle(nombre).toolbar {
                Menu { ForEach(Hoja.allCases) { h in Button(h.nombre, systemImage: h.icono) { hoja = h } } } label: { Label("Agregar", systemImage: "plus.circle.fill") }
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
            VStack(alignment: .leading, spacing: 2) {
                Text(item.titulo).font(.body.weight(.semibold)).strikethrough(item.pagado == true)
                Text(detalle).font(.subheadline).foregroundStyle(.secondary)
            }
            Spacer()
            if let m = item.monto, let mo = item.moneda { Text(Formato.monto(m, mo)).font(.body.weight(.bold)).monospacedDigit() }
            if item.esPago {
                Button { if item.pagado == true { despagar() } else if item.variable == 1 { monto = "\((item.monto ?? 0) / 100)"; preguntar = true } else { pagar(nil) } } label: {
                    Image(systemName: item.pagado == true ? "checkmark.circle.fill" : "circle").font(.title2).foregroundStyle(item.pagado == true ? Color.hoja : Color.cafe)
                }.buttonStyle(.borderless).accessibilityLabel(item.pagado == true ? "Quitar la marca de pagado" : "Marcar como pagado")
            }
        }
        .alert("¿Cuánto pagó esta vez?", isPresented: $preguntar) {
            TextField("Monto", text: $monto)
            Button("Marcar como pagado") { if let c = Formato.leerMonto(monto) { pagar(c) } else { sesion.error = "Escriba un monto válido, por ejemplo 12500" } }
            Button("Cancelar", role: .cancel) {}
        }
    }
    private var detalle: String {
        var p = [conFecha ? Formato.bonita(item.fecha, "dMMM") : item.esPago ? "Pago" : item.hora.map(Formato.hora) ?? "Todo el día"]
        if let l = item.lugar, !l.isEmpty { p.append(l) }
        if let c = item.cuota, let t = item.cuotas { p.append("Cuota \(c) de \(t)") }
        if item.compartido == 1 { p.append(item.mio ? "Compartido" : item.de) }
        return p.joined(separator: " · ")
    }
    private func pagar(_ real: Int?) {
        var c: [String: Any] = ["fecha": item.fecha]; if let real { c["monto"] = real }
        let cuerpo = c
        Task { _ = await sesion.cambio { let _: Vacio = try await Cliente.pedir("POST", "pagos/\(item.numero)/pagar", cuerpo) } }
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
                                    Circle().fill(x.fecha == d.hoy ? Color.cafe : .arena).frame(width: 6).opacity(x.items.contains { $0.esPago && $0.pagado != true } ? 1 : 0)
                                }.frame(height: 6)
                            }
                            .frame(maxWidth: .infinity).padding(.vertical, 8)
                            .foregroundStyle(x.fecha == d.hoy ? Color.noche : .crema)
                            .background(x.fecha == d.hoy ? Color.menta : .white.opacity(0.08), in: .rect(cornerRadius: 10))
                            .accessibilityElement(children: .ignore).accessibilityLabel("\(Formato.bonita(x.fecha)): \(x.items.count) anotaciones")
                        }
                    }
                    if !d.por_pagar.isEmpty { Text("Por pagar: " + d.por_pagar.sorted { $0.key < $1.key }.map { Formato.monto($0.value, $0.key) }.joined(separator: " y ")).foregroundStyle(Color.arena) }
                }.padding(.vertical, 8).foregroundStyle(Color.crema)
            }.listRowBackground(Color.noche)
            if d.por_revisar > 0 { Label("Recibos por revisar: \(d.por_revisar)", systemImage: "doc.viewfinder").foregroundStyle(Color.cafe) }
            if !d.atrasados.isEmpty { Section("Pagos atrasados") { ForEach(d.atrasados) { Renglon(item: $0, conFecha: true) } } }
            ForEach(d.dias.filter { !$0.items.isEmpty }) { x in Section(x.fecha == d.hoy ? "Hoy" : Formato.bonita(x.fecha)) { ForEach(x.items) { Renglon(item: $0) } } }
            if d.dias.allSatisfy({ $0.items.isEmpty }) { Text("No tiene nada en los próximos 8 días.").foregroundStyle(.secondary) }
            Section("Usted este mes") { Resumen(totales: d.mes) }
            Section { Button("Cerrar sesión", role: .destructive) { Task { await sesion.salir() } } }
        }
    }
}

struct Resumen: View {
    let totales: [String: Totales]
    var juntas = false
    var body: some View {
        if totales.isEmpty { Text("Sin movimientos.").foregroundStyle(.secondary) }
        ForEach(totales.sorted { $0.key < $1.key }, id: \.key) { m, t in
            if juntas && t.ingresos == 0 { LabeledContent("Gastaron juntos", value: Formato.monto(t.gastos, m)).bold() } else {
                LabeledContent("Entró", value: Formato.monto(t.ingresos, m))
                LabeledContent("Salió", value: Formato.monto(t.gastos, m))
                LabeledContent(t.ingresos >= t.gastos ? "Queda" : "Faltó", value: Formato.monto(abs(t.ingresos - t.gastos), m)).bold()
            }
        }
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
                    ForEach(r.items) { i in Renglon(item: i).swipeActions { if i.mio { Borrar(ruta: "\(i.esPago ? "pagos" : "eventos")/\(i.numero)", titulo: i.repeticion == "unico" ? "Borrar" : "Borrar todos") } } }
                }
            }
        }
    }
}

struct Borrar: View {
    @EnvironmentObject var sesion: Sesion
    let ruta: String
    var titulo = "Borrar"
    var body: some View { Button(titulo, role: .destructive) { Task { _ = await sesion.cambio { let _: Vacio = try await Cliente.pedir("DELETE", ruta) } } } }
}

struct VistaFinanzas: View {
    @State private var ambito = "mias"
    @State private var mes = Date.now
    var body: some View {
        VStack(spacing: 8) {
            Picker("Ver", selection: $ambito) { Text("Solo mías").tag("mias"); Text("Compartidas").tag("compartidas") }.pickerStyle(.segmented).padding(.horizontal)
            Cambiar(texto: Formato.bonita(Formato.fecha(mes), "MMMMyyyy")) { mes = Calendar.current.date(byAdding: .month, value: $0, to: mes) ?? mes }
            Cargador<Finanzas, _>(ruta: "finanzas?mes=\(Formato.fecha(mes).prefix(7))&ambito=\(ambito)") { d in
                Section { Resumen(totales: d.totales, juntas: ambito == "compartidas") }
                if !d.personas.isEmpty { Section("Quién pagó") { grupos(d.personas) } }
                if !d.categorias.isEmpty { Section("En qué se fue") { grupos(d.categorias) } }
                Section("Movimientos") {
                    ForEach(d.movimientos) { m in
                        HStack {
                            Image(systemName: m.tipo == "gasto" ? "arrow.up.circle" : "arrow.down.circle").foregroundStyle(m.tipo == "gasto" ? Color.cafe : .hoja)
                            VStack(alignment: .leading) { Text(m.detalle.isEmpty ? m.categoria : m.detalle); Text("\(Formato.bonita(m.fecha, "dMMM")) · \(m.categoria)\(m.mio ? "" : " · \(m.de)")").font(.subheadline).foregroundStyle(.secondary) }
                            Spacer()
                            if m.recibo_id != nil { Image(systemName: "paperclip").accessibilityLabel("Tiene recibo") }
                            Text(Formato.monto(m.monto, m.moneda)).bold().monospacedDigit()
                        }.swipeActions { if m.mio { Borrar(ruta: "movimientos/\(m.id)") } }
                    }
                }
            }
        }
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
    @State private var anio = Calendar.current.component(.year, from: .now)
    var body: some View {
        VStack(spacing: 8) {
            Cambiar(texto: String(anio)) { anio += $0 }
            Cargador<Negocio, _>(ruta: "negocio?anio=\(anio)") { d in
                Section { ForEach(d.meses.sorted { $0.key < $1.key }, id: \.key) { m, v in LabeledContent("Total \(String(anio))", value: Formato.monto(v.reduce(0, +), m)).font(.title3.bold()) }; Text("Solo entradas. Nadie más las ve.").foregroundStyle(.secondary) }
                Section("Entradas") {
                    ForEach(d.ingresos) { i in
                        HStack { VStack(alignment: .leading) { Text(i.cliente.isEmpty ? "Entrada" : i.cliente); Text("\(Formato.bonita(i.fecha, "dMMM")) · \(i.metodo)").font(.subheadline).foregroundStyle(.secondary) }; Spacer(); Text(Formato.monto(i.monto, i.moneda)).bold().monospacedDigit() }
                            .swipeActions { Borrar(ruta: "negocio/\(i.id)") }
                    }
                }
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
                Button { Task { _ = await sesion.cambio { let _: Vacio = try await Cliente.pedir("PATCH", "notas/\(n.id)", ["hecha": n.hecha == 0]) } } } label: {
                    Label { Text(n.texto).strikethrough(n.hecha == 1).foregroundStyle(n.hecha == 1 ? .secondary : .primary) } icon: { Image(systemName: n.hecha == 1 ? "checkmark.circle.fill" : "circle") }
                }.buttonStyle(.plain).swipeActions { Borrar(ruta: "notas/\(n.id)") }
            }
        }
    }
}
