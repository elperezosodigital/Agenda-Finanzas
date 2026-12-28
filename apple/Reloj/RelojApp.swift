import SwiftUI
import WatchConnectivity

/// En la muñeca: lo de hoy y mañana, y apuntar por voz.
@MainActor final class EstadoReloj: NSObject, ObservableObject, WCSessionDelegate {
    @Published var dias: [Dia] = []
    @Published var hoy = ""
    @Published var mensaje: String?
    @Published var conectado = Credencial.token != nil
    override init() { super.init(); WCSession.default.delegate = self; WCSession.default.activate() }
    func cargar() async {
        guard conectado else { return }
        do { let i: Inicio = try await Cliente.pedir("GET", "inicio"); dias = i.dias; hoy = i.hoy; mensaje = nil } catch { mensaje = error.localizedDescription }
    }
    func apuntar(_ t: String) async {
        do { let r: Frase = try await Cliente.pedir("POST", "siri/nota", ["texto": t]); mensaje = r.texto } catch { mensaje = error.localizedDescription }
    }
    private func recibir(servidor: String, token: String) { Credencial.servidor = servidor; Credencial.token = token.isEmpty ? nil : token; conectado = !token.isEmpty; if !conectado { dias = [] }; Task { await cargar() } }
    nonisolated private func leer(_ c: [String: Any]) {
        guard let s = c["servidor"] as? String, let t = c["token"] as? String else { return }
        Task { @MainActor in self.recibir(servidor: s, token: t) }
    }
    nonisolated func session(_ s: WCSession, activationDidCompleteWith e: WCSessionActivationState, error: Error?) { leer(s.receivedApplicationContext) }
    nonisolated func session(_ s: WCSession, didReceiveApplicationContext c: [String: Any]) { leer(c) }
}

@main struct RelojApp: App {
    @StateObject private var estado = EstadoReloj()
    @Environment(\.scenePhase) private var fase
    var body: some Scene {
        WindowGroup {
            NavigationStack {
                List {
                    if !estado.conectado { Text("Abra la app en su iPhone y entre con su usuario.") } else {
                        TextFieldLink(prompt: Text("Diga el apunte")) { Label("Apuntar", systemImage: "mic.fill") } onSubmit: { t in Task { await estado.apuntar(t) } }
                            .listItemTint(.menta).foregroundStyle(Color.noche)
                        if let m = estado.mensaje { Text(m).font(.footnote) }
                        ForEach(estado.dias.filter { !$0.items.isEmpty }.prefix(3)) { d in
                            Section(d.fecha == estado.hoy ? "Hoy" : Formato.bonita(d.fecha, "EEEEd")) {
                                ForEach(d.items) { i in
                                    VStack(alignment: .leading) {
                                        Text(i.titulo).font(.headline)
                                        Text(i.esPago ? "\(i.pagado == true ? "Pagado" : "Pagar") \(Formato.monto(i.monto ?? 0, i.moneda ?? "CRC"))" : i.hora.map(Formato.hora) ?? "Todo el día").foregroundStyle(i.esPago ? Color.arena : .menta)
                                    }
                                }
                            }
                        }
                        if estado.dias.allSatisfy({ $0.items.isEmpty }) { Text("Nada en los próximos 8 días.") }
                    }
                }.navigationTitle("Agenda")
            }
            .environment(\.locale, Formato.espanol)
            .onChange(of: fase, initial: true) { _, f in if f == .active { Task { await estado.cargar() } } }
        }
    }
}
