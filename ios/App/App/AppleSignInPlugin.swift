import Capacitor
import AuthenticationServices
import CryptoKit
import UIKit

/* Natives "Sign in with Apple" statt eines generischen Web-OAuth-Flows
   (wie bei Google) - Apple erwartet fuer Guideline 4.8 ausdruecklich die
   native ASAuthorizationController-Erfahrung (Face ID/Touch ID,
   System-Dialog), nicht nur eine Weiterleitung auf appleid.apple.com im
   In-App-Browser. Das Ergebnis (identityToken + der dazugehoerige, NICHT
   gehashte Nonce) geht an Supabase (supabase.auth.signInWithIdToken),
   das verifiziert den Token direkt bei Apple - kein eigener Server-Code
   dafuer noetig.

   Nonce-Ablauf (von Apple vorgeschrieben, gegen Replay-Angriffe): ein
   zufaelliger Nonce wird erzeugt, nur sein SHA256-Hash geht an Apple in
   der Autorisierungs-Anfrage, der RAW-Nonce geht separat an Supabase zur
   Verifikation - deshalb beides zusammen in einer Klasse statt verteilt. */
@objc(AppleSignInPlugin)
public class AppleSignInPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "AppleSignInPlugin"
    public let jsName = "AppleSignIn"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "signIn", returnType: CAPPluginReturnPromise),
    ]

    private var currentDelegate: AppleSignInDelegate?

    @objc func signIn(_ call: CAPPluginCall) {
        let rawNonce = Self.randomNonceString()
        let request = ASAuthorizationAppleIDProvider().createRequest()
        request.requestedScopes = [.fullName, .email]
        request.nonce = Self.sha256(rawNonce)

        let controller = ASAuthorizationController(authorizationRequests: [request])
        let delegate = AppleSignInDelegate(rawNonce: rawNonce, viewController: bridge?.viewController) { result in
            switch result {
            case .success(let payload):
                call.resolve(payload)
            case .cancelled:
                call.reject("cancelled")
            case .failure(let message):
                call.reject(message)
            }
            // Haelt den Delegate am Leben bis zum Abschluss (ASAuthorizationController
            // haelt selbst keine starke Referenz), danach loesen - sonst wuerde ein
            // zweiter Login-Versuch den vorherigen Callback ueberschreiben.
            self.currentDelegate = nil
        }
        currentDelegate = delegate
        controller.delegate = delegate
        controller.presentationContextProvider = delegate
        controller.performRequests()
    }

    private static func randomNonceString(length: Int = 32) -> String {
        let charset: [Character] = Array("0123456789ABCDEFGHIJKLMNOPQRSTUVXYZabcdefghijklmnopqrstuvwxyz-._")
        var result = ""
        var remaining = length
        while remaining > 0 {
            var random: UInt8 = 0
            _ = SecRandomCopyBytes(kSecRandomDefault, 1, &random)
            if random < charset.count {
                result.append(charset[Int(random)])
                remaining -= 1
            }
        }
        return result
    }

    private static func sha256(_ input: String) -> String {
        let hashed = SHA256.hash(data: Data(input.utf8))
        return hashed.map { String(format: "%02x", $0) }.joined()
    }
}

private enum AppleSignInResult {
    case success([String: Any])
    case cancelled
    case failure(String)
}

private final class AppleSignInDelegate: NSObject, ASAuthorizationControllerDelegate, ASAuthorizationControllerPresentationContextProviding {
    private let rawNonce: String
    private weak var viewController: UIViewController?
    private let completion: (AppleSignInResult) -> Void

    init(rawNonce: String, viewController: UIViewController?, completion: @escaping (AppleSignInResult) -> Void) {
        self.rawNonce = rawNonce
        self.viewController = viewController
        self.completion = completion
    }

    func presentationAnchor(for controller: ASAuthorizationController) -> ASPresentationAnchor {
        viewController?.view.window ?? UIWindow()
    }

    func authorizationController(controller: ASAuthorizationController, didCompleteWithAuthorization authorization: ASAuthorization) {
        guard let credential = authorization.credential as? ASAuthorizationAppleIDCredential,
              let tokenData = credential.identityToken,
              let identityToken = String(data: tokenData, encoding: .utf8)
        else {
            completion(.failure("Kein gueltiger Apple-Token erhalten."))
            return
        }

        // Nur beim ALLERERSTEN Login eines Apple-Kontos auf diesem Geraet
        // liefert Apple ueberhaupt Name-Daten - bei jedem weiteren Login
        // sind givenName/familyName nil, das ist kein Fehler.
        let fullName = [credential.fullName?.givenName, credential.fullName?.familyName]
            .compactMap { $0 }
            .joined(separator: " ")

        completion(.success([
            "identityToken": identityToken,
            "nonce": rawNonce,
            "email": credential.email ?? "",
            "fullName": fullName,
            "userIdentifier": credential.user,
        ]))
    }

    func authorizationController(controller: ASAuthorizationController, didCompleteWithError error: Error) {
        if let authError = error as? ASAuthorizationError, authError.code == .canceled {
            completion(.cancelled)
        } else {
            completion(.failure(error.localizedDescription))
        }
    }
}
