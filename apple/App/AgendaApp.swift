import SwiftUI
import UserNotifications
#if os(iOS)
import BackgroundTasks
#endif

@MainActor final class Sesion: ObservableObject {
    @Published var yo: Yo?
    @Published var error: String?
    @Published var cambios = 0 // las pantallas se vuelven a cargar cuando cambia
    @Published var pagado: Pagado? // recién pagado: se ofrece adjuntar el comprobante
    struct Pagado: Identifiable { let id: Int }
    @Published var conectado = Credencial.token != nil

    func intentar(_ f: () async throws -> Void) async {
        do { try await f() } catch is CancellationError {} catch {
            if (error as? Falla)?.estado == 401, conectado { olvidar() }
            self.error = error.localizedDescription
        }
    }
    func entrar(servidor: String, usuario: String, clave: String, dispositivo: String) async {
        await intentar {
            struct Llave: Decodable { let token: String }
            Credencial.token = nil; Credencial.servidor = Cliente.direccion(servidor)
            let l: Llave = try await Cliente.pedir("POST", "entrar", ["usuario": usuario, "clave": clave, "dispositivo": dispositivo])
            Credencial.token = l.token; conectado = true
            await cargar()
        }
    }
    func cargar() async {
        guard conectado else { return }
        await intentar {
            yo = try await Cliente.pedir("GET", "yo")
            EnlaceReloj.unico.mandar()
            try await Avisos.programar(zona: yo?.zona)
        }
    }
    func cambio(_ f: () async throws -> Void) async -> Bool {
        var bien = false
        await intentar { try await f(); bien = true }
        if bien { cambios += 1; await intentar { try await Avisos.programar(zona: yo?.zona) } }
        return bien
    }
    func salir() async { let _: Vacio? = try? await Cliente.pedir("POST", "salir", [:]); olvidar() }
    private func olvidar() { Credencial.token = nil; yo = nil; conectado = false; EnlaceReloj.unico.mandar(); Avisos.quitar() }
}

@main struct AgendaApp: App {
    @StateObject private var sesion = Sesion()
    @Environment(\.scenePhase) private var fase
    init() { EnlaceReloj.unico.activar(); UNUserNotificationCenter.current().delegate = MostrarAvisos.unico }
    var body: some Scene {
        WindowGroup {
            Group { if sesion.conectado { Principal() } else { Entrar() } }
                .environmentObject(sesion).tint(.hoja).environment(\.locale, Formato.espanol)
                .alert("Aviso", isPresented: Binding(get: { sesion.error != nil }, set: { if !$0 { sesion.error = nil } })) { Button("Entendido") {} } message: { Text(sesion.error ?? "") }
                .onChange(of: fase, initial: true) { _, f in
                    if f == .active { Task { await sesion.cargar(); sesion.cambios += 1 } }
                    #if os(iOS)
                    if f == .background { Avisos.pedirRepaso() }
                    #endif
                }
        }
        #if os(iOS)
        .backgroundTask(.appRefresh(Avisos.tarea)) { Avisos.pedirRepaso(); try? await Avisos.programar(zona: nil) }
        #endif
    }
}

struct Entrar: View {
    @EnvironmentObject var sesion: Sesion
    @State private var servidor = Credencial.servidor
    @State private var usuario = ""
    @State private var clave = ""
    @State private var ocupado = false
    var body: some View {
        Form {
            Section { Text("Su agenda y sus finanzas").font(.title2.bold()); Text("Escriba la dirección que muestra su servidor Windows, por ejemplo agenda.midominio.com o 192.168.1.20:8377.").foregroundStyle(.secondary) }
            Section {
                TextField("Servidor", text: $servidor)
                TextField("Usuario", text: $usuario).textContentType(.username)
                SecureField("Clave", text: $clave).textContentType(.password)
            }
            #if os(iOS)
            .textInputAutocapitalization(.never)
            #endif
            .autocorrectionDisabled()
            Button("Entrar") {
                ocupado = true
                #if os(iOS)
                let aparato = UIDevice.current.model
                #else
                let aparato = "Mac"
                #endif
                Task { await sesion.entrar(servidor: servidor, usuario: usuario, clave: clave, dispositivo: aparato); ocupado = false }
            }.disabled(ocupado || servidor.isEmpty || usuario.isEmpty || clave.isEmpty)
        }.formStyle(.grouped)
    }
}
