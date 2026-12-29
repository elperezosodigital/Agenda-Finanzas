import Foundation
import UserNotifications
#if os(iOS)
import BackgroundTasks
import WatchConnectivity
#endif

/// Los recordatorios se programan en el propio aparato, así suenan aunque el servidor esté apagado.
/// Lo que alguien agregue desde otro aparato entra cuando esta app se abre o cuando el sistema le da un repaso.
enum Avisos {
    static let tarea = "com.elperezosodigital.agendafinanzas.recordatorios"
    static func programar(zona: String?) async throws {
        guard Credencial.token != nil else { return }
        let centro = UNUserNotificationCenter.current()
        guard try await centro.requestAuthorization(options: [.alert, .sound, .badge]) else { return }
        struct R: Decodable { let recordatorios: [Recordatorio] }
        let r: R = try await Cliente.pedir("GET", "recordatorios")
        if let zona { UserDefaults.standard.set(zona, forKey: "zona") }
        let huso = TimeZone(identifier: zona ?? UserDefaults.standard.string(forKey: "zona") ?? "") ?? .current
        centro.removeAllPendingNotificationRequests()
        for a in r.recordatorios {
            let n = a.cuando.split(whereSeparator: { "-T:".contains($0) }).compactMap { Int($0) }
            guard n.count == 5 else { continue }
            let c = UNMutableNotificationContent(); c.title = a.titulo; c.body = a.texto; c.sound = .default
            var f = DateComponents(year: n[0], month: n[1], day: n[2], hour: n[3], minute: n[4]); f.timeZone = huso
            try await centro.add(UNNotificationRequest(identifier: a.clave, content: c, trigger: UNCalendarNotificationTrigger(dateMatching: f, repeats: false)))
        }
        try await contarCambios(centro)
    }
    /// Lo que la pareja agregó, cambió o borró. Se revisa al abrir la app y en cada repaso del sistema.
    private static func contarCambios(_ centro: UNUserNotificationCenter) async throws {
        struct R: Decodable { let avisos: [Aviso] }
        let r: R = try await Cliente.pedir("GET", "avisos")
        let cajon = UserDefaults.standard, visto = cajon.object(forKey: "avisoVisto") as? Int
        cajon.set(r.avisos.map(\.id).max() ?? visto ?? 0, forKey: "avisoVisto")
        guard let visto else { return } // la primera vez no se repite lo viejo
        for a in r.avisos where a.id > visto && a.clave.hasPrefix("cambio-") {
            let c = UNMutableNotificationContent(); c.title = a.titulo; c.body = a.texto; c.sound = .default
            try await centro.add(UNNotificationRequest(identifier: a.clave, content: c, trigger: nil))
        }
    }
    static func quitar() { UNUserNotificationCenter.current().removeAllPendingNotificationRequests(); UserDefaults.standard.removeObject(forKey: "avisoVisto") }
    #if os(iOS)
    static func pedirRepaso() {
        let p = BGAppRefreshTaskRequest(identifier: tarea); p.earliestBeginDate = .now.addingTimeInterval(3600)
        try? BGTaskScheduler.shared.submit(p)
    }
    #endif
}

/// Sin esto, los avisos no se ven mientras la app está abierta.
final class MostrarAvisos: NSObject, UNUserNotificationCenterDelegate {
    static let unico = MostrarAvisos()
    func userNotificationCenter(_ c: UNUserNotificationCenter, willPresent n: UNNotification) async -> UNNotificationPresentationOptions { [.banner, .list, .sound] }
}

/// Le pasa al reloj la dirección y la llave, para no escribir la clave en la muñeca.
final class EnlaceReloj: NSObject {
    static let unico = EnlaceReloj()
    #if os(iOS)
    func activar() { guard WCSession.isSupported() else { return }; WCSession.default.delegate = self; WCSession.default.activate() }
    func mandar() {
        guard WCSession.isSupported(), WCSession.default.activationState == .activated else { return }
        try? WCSession.default.updateApplicationContext(["servidor": Credencial.servidor, "token": Credencial.token ?? ""])
    }
    #else
    func activar() {}
    func mandar() {}
    #endif
}
#if os(iOS)
extension EnlaceReloj: WCSessionDelegate {
    func session(_ s: WCSession, activationDidCompleteWith e: WCSessionActivationState, error: Error?) { mandar() }
    func sessionDidBecomeInactive(_ s: WCSession) {}
    func sessionDidDeactivate(_ s: WCSession) { s.activate() }
}
#endif
