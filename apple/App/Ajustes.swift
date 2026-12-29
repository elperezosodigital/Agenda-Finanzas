import SwiftUI

struct Ajustes: View {
    @EnvironmentObject var sesion: Sesion
    @Environment(\.dismiss) private var cerrar
    @State private var privacidad = "nada"
    @State private var cambio = ""
    @State private var negocio = false
    var body: some View {
        NavigationStack {
            Form {
                if let h = sesion.yo?.hogar, !h.isEmpty {
                    Section("Lo que no comparte") {
                        Picker("\(h.map(\.nombre).joined(separator: " y ")) puede ver", selection: $privacidad) { Text("Nada").tag("nada"); Text("Solo los totales").tag("totales"); Text("Todo, sin cambiarlo").tag("todo") }
                    }
                }
                Section {
                    TextField(sesion.yo?.cambio_hoy.map { "Automático: \(Formato.numero($0))" } ?? "Por ejemplo 505", text: $cambio)
                } header: { Text("Colones por dólar") } footer: { Text("Déjelo vacío para usar el que publica Hacienda cada día.") }
                Section { Toggle("Sumar los ingresos del negocio a mis finanzas", isOn: $negocio) }
                Section { Button("Cerrar sesión", role: .destructive) { Task { cerrar(); await sesion.salir() } } }
            }
            .formStyle(.grouped).navigationTitle("Ajustes")
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button("Cancelar") { cerrar() } }
                ToolbarItem(placement: .confirmationAction) { Button("Guardar") { guardar() } }
            }
        }
        .frame(minWidth: 320, minHeight: 380)
        .onAppear { privacidad = sesion.yo?.privacidad ?? "nada"; cambio = sesion.yo?.tipo_cambio.map(Formato.numero) ?? ""; negocio = sesion.yo?.negocio_en_casa ?? false }
    }
    private func guardar() {
        let escrito = cambio.trimmingCharacters(in: .whitespaces), valor = Formato.leerMonto(escrito)
        if !escrito.isEmpty && valor == nil { sesion.error = "Escriba el tipo de cambio, por ejemplo 505,30"; return }
        let c: [String: Any] = ["privacidad": privacidad, "negocio_en_casa": negocio, "tipo_cambio": valor.map { $0 as Any } ?? NSNull()]
        Task { if await sesion.cambio({ let y: Yo = try await Cliente.pedir("PATCH", "yo", c); sesion.yo = y }) { cerrar() } }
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
        }.frame(minWidth: 320, minHeight: 300)
    }
    private func guardar() {
        guard let id = recibo?.id else { return }
        Task { if await sesion.cambio({ let _: Vacio = try await Cliente.pedir("PATCH", "movimientos/\(movimiento)", ["recibo_id": id]) }) { cerrar() } }
    }
}
