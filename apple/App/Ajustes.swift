import SwiftUI

struct Ajustes: View {
    @EnvironmentObject var sesion: Sesion
    @Environment(\.dismiss) private var cerrar
    @State private var nombre = ""
    @State private var moneda = "CRC"
    @State private var zona = ""
    @State private var privacidad = "nada"
    @State private var cambio = ""
    @State private var negocio = false
    var body: some View {
        NavigationStack {
            Form {
                Section {
                    TextField("Su nombre", text: $nombre)
                    Picker("Moneda principal", selection: $moneda) { Text("Colones (₡)").tag("CRC"); Text("Dólares ($)").tag("USD") }
                    Picker("Zona horaria", selection: $zona) { ForEach(zonas, id: \.self) { Text($0.replacingOccurrences(of: "_", with: " ")) } }
                }
                if let h = sesion.yo?.hogar, !h.isEmpty {
                    Section("Lo que no comparte") {
                        Picker("\(h.map(\.nombre).joined(separator: " y ")) puede ver", selection: $privacidad) { Text("Nada").tag("nada"); Text("Solo los totales").tag("totales"); Text("Todo, sin cambiarlo").tag("todo") }
                    }
                }
                Section {
                    TextField(sesion.yo?.cambio_hoy.map { "Automático: \(Formato.numero($0))" } ?? "Por ejemplo 505", text: $cambio)
                } header: { Text("Colones por dólar") } footer: { Text("Déjelo vacío para usar el que publica Hacienda cada día.") }
                Section { Toggle("Sumar los ingresos del negocio a mis finanzas", isOn: $negocio) }
                AjustesPareja()
                AjustesDispositivos()
                Section { Button("Cerrar sesión", role: .destructive) { Task { cerrar(); await sesion.salir() } } }
            }
            .formStyle(.grouped).navigationTitle("Ajustes")
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button("Cancelar") { cerrar() } }
                ToolbarItem(placement: .confirmationAction) { Button("Guardar") { guardar() } }
            }
        }
        .frame(minWidth: 320, minHeight: 380).conErrores()
        .onAppear {
            guard zona.isEmpty, let y = sesion.yo else { return }
            nombre = y.nombre; moneda = y.moneda; zona = y.zona
            privacidad = y.privacidad ?? "nada"; cambio = y.tipo_cambio.map(Formato.numero) ?? ""; negocio = y.negocio_en_casa ?? false
        }
    }
    private var zonas: [String] {
        var l = ["America/Costa_Rica", "America/New_York", "America/Chicago", "America/Los_Angeles"]
        for z in [TimeZone.current.identifier, sesion.yo?.zona ?? "", zona] where !z.isEmpty && !l.contains(z) { l.append(z) }
        return l
    }
    private func guardar() {
        let escrito = cambio.trimmingCharacters(in: .whitespaces), valor = Formato.leerMonto(escrito)
        if !escrito.isEmpty && valor == nil { sesion.error = "Escriba el tipo de cambio, por ejemplo 505,30"; return }
        let c: [String: Any] = ["nombre": nombre, "moneda": moneda, "zona": zona, "privacidad": privacidad, "negocio_en_casa": negocio, "tipo_cambio": valor.map { $0 as Any } ?? NSNull()]
        Task { if await sesion.cambio({ let y: Yo = try await Cliente.pedir("PATCH", "yo", c); sesion.yo = y }) { cerrar() } }
    }
}

/// Invitar, unirse o dejar de compartir. Cada botón se aplica al momento, sin esperar a Guardar.
private struct AjustesPareja: View {
    @EnvironmentObject var sesion: Sesion
    @State private var codigo = ""
    @State private var tipo = "hogar"
    @State private var recibido = ""
    @State private var salir = false
    @State private var ocupado = false
    private var hogar: [Persona] { sesion.yo?.hogar ?? [] }
    var body: some View {
        Section {
            if hogar.isEmpty {
                TextField("Código que le dieron", text: $recibido).autocorrectionDisabled()
                Button("Conectar con ese código") { hacer { let _: Vacio = try await Cliente.pedir("POST", "hogar/unirse", ["codigo": recibido]); recibido = "" } }.disabled(recibido.isEmpty || ocupado)
            }
            Button("Crear código para mi pareja") { invitar("hogar") }.disabled(ocupado)
            Button("Crear código para otra persona, sin compartir") { invitar("aparte") }.disabled(ocupado)
            if !codigo.isEmpty {
                VStack(alignment: .leading, spacing: 4) {
                    Text(codigo).font(.title2.monospaced().bold()).textSelection(.enabled)
                    Text("\(tipo == "hogar" ? "Déselo a su pareja" : "Déselo a la otra persona"). Sirve una vez y vence en 7 días.").font(.subheadline).foregroundStyle(.secondary)
                }
                ShareLink("Enviar el código", item: codigo)
            }
            if !hogar.isEmpty {
                Button("Dejar de compartir", role: .destructive) { salir = true }.disabled(ocupado)
                    .confirmationDialog("¿Dejar de compartir con \(hogar.map(\.nombre).joined(separator: " y "))?", isPresented: $salir, titleVisibility: .visible) {
                        Button("Dejar de compartir", role: .destructive) { hacer { let _: Vacio = try await Cliente.pedir("POST", "hogar/salir", [:]); codigo = "" } }
                    }
            }
        } header: { Text("Compartir con su pareja") } footer: {
            Text(hogar.isEmpty ? "Cada quien tiene sus finanzas aparte. Solo se ve lo que marquen como compartido." : "Está compartiendo con \(hogar.map(\.nombre).joined(separator: " y ")).")
        }
    }
    private func invitar(_ t: String) {
        struct R: Decodable { let codigo: String }
        hacer { let r: R = try await Cliente.pedir("POST", "hogar/invitacion", ["tipo": t]); tipo = t; codigo = "\(r.codigo.prefix(5))-\(r.codigo.dropFirst(5))" }
    }
    private func hacer(_ f: @escaping () async throws -> Void) {
        ocupado = true
        Task { _ = await sesion.cambio { try await f(); sesion.yo = try await Cliente.pedir("GET", "yo") }; ocupado = false }
    }
}

private struct AjustesDispositivos: View {
    @EnvironmentObject var sesion: Sesion
    @State private var lista: [Dispositivo] = []
    @State private var llave = ""
    var body: some View {
        Section("Dispositivos conectados") {
            ForEach(lista) { d in
                HStack {
                    VStack(alignment: .leading) { Text(d.nombre); Text(d.este ? "Este dispositivo" : "Último uso: \(Formato.bonita(String(d.usado.prefix(10)), "dMMM"))").font(.subheadline).foregroundStyle(.secondary) }
                    Spacer()
                    if !d.este { Button("Quitar", role: .destructive) { Task { await sesion.intentar { let _: Vacio = try await Cliente.pedir("DELETE", "dispositivos/\(d.id)") }; await cargar() } }.buttonStyle(.borderless) }
                }
            }
        }
        .task { await cargar() }
        Section {
            Button("Crear llave para atajos de Siri") {
                struct R: Decodable { let token: String }
                Task { await sesion.intentar { let r: R = try await Cliente.pedir("POST", "dispositivos/atajo", [:]); llave = r.token }; await cargar() }
            }
            if !llave.isEmpty { Text(llave).font(.footnote.monospaced()).textSelection(.enabled) }
        } footer: { Text(llave.isEmpty ? "Con esta app Siri ya funciona. La llave es solo para un aparato sin la app." : "Cópiela ahora; no se vuelve a mostrar. Solo permite leer el día y guardar apuntes.") }
    }
    private func cargar() async {
        struct R: Decodable { let dispositivos: [Dispositivo] }
        await sesion.intentar { let r: R = try await Cliente.pedir("GET", "dispositivos"); lista = r.dispositivos }
    }
}

/// Se abre después de marcar un pago, para adjuntar el comprobante en ese momento.
struct Comprobante: View {
    @EnvironmentObject var sesion: Sesion
    @Environment(\.dismiss) private var cerrar
    let movimiento: Int
    @State private var recibo: ReciboSubido?
    var body: some View {
        NavigationStack {
            Form { CampoRecibo(recibo: $recibo, pendiente: false) }
                .formStyle(.grouped).navigationTitle("Adjuntar comprobante")
                .toolbar {
                    ToolbarItem(placement: .cancellationAction) { Button("Ahora no") { cerrar() } }
                    ToolbarItem(placement: .confirmationAction) { Button("Guardar") { guardar() }.disabled(recibo == nil) }
                }
        }.frame(minWidth: 320, minHeight: 300).conErrores()
    }
    private func guardar() {
        guard let id = recibo?.id else { return }
        Task { if await sesion.cambio({ let _: Vacio = try await Cliente.pedir("PATCH", "movimientos/\(movimiento)", ["recibo_id": id]) }) { cerrar() } }
    }
}
