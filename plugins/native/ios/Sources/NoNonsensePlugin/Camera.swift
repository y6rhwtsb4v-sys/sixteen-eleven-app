import Foundation
import UIKit
import Capacitor
import AVFoundation
import ImageIO

let appBlue = UIColor(red: 0x10 / 255.0, green: 0x29 / 255.0, blue: 0xC9 / 255.0, alpha: 1)

/// Our own camera screen: a barcode answers at once, the shutter returns a photo.
final class CameraController: UIViewController, AVCaptureMetadataOutputObjectsDelegate, AVCapturePhotoCaptureDelegate {
    private let barcodes: Bool
    private var finish: (([String: Any]) -> Void)?
    private let session = AVCaptureSession()
    private let photoOutput = AVCapturePhotoOutput()
    private let queue = DispatchQueue(label: "nnc.camera")
    private var device: AVCaptureDevice?
    private var preview: AVCaptureVideoPreviewLayer?
    private let torchButton = UIButton(type: .system)
    private let shutter = UIButton(type: .custom)
    private let denied: Bool

    init(barcodes: Bool, denied: Bool, finish: @escaping ([String: Any]) -> Void) {
        self.barcodes = barcodes
        self.denied = denied
        self.finish = finish
        super.init(nibName: nil, bundle: nil)
        modalPresentationStyle = .fullScreen
    }

    required init?(coder: NSCoder) { fatalError("not used") }

    override var preferredStatusBarStyle: UIStatusBarStyle { .lightContent }

    override func viewDidLoad() {
        super.viewDidLoad()
        view.backgroundColor = appBlue
        if denied { buildDenied() } else { buildCamera() }
    }

    override func viewDidLayoutSubviews() {
        super.viewDidLayoutSubviews()
        preview?.frame = view.bounds
    }

    override func viewWillDisappear(_ animated: Bool) {
        super.viewWillDisappear(animated)
        let session = self.session
        queue.async { if session.isRunning { session.stopRunning() } }
    }

    private func textButton(_ title: String, _ action: Selector) -> UIButton {
        let b = UIButton(type: .system)
        b.setTitle(title, for: .normal)
        b.setTitleColor(.white, for: .normal)
        b.titleLabel?.font = .preferredFont(forTextStyle: .headline)
        b.titleLabel?.adjustsFontForContentSizeCategory = true
        b.addTarget(self, action: action, for: .touchUpInside)
        b.heightAnchor.constraint(greaterThanOrEqualToConstant: 44).isActive = true
        return b
    }

    private func words(_ text: String, style: UIFont.TextStyle) -> UILabel {
        let l = UILabel()
        l.text = text
        l.textColor = .white
        l.font = .preferredFont(forTextStyle: style)
        l.adjustsFontForContentSizeCategory = true
        l.numberOfLines = 0
        return l
    }

    private func buildDenied() {
        let title = words("The camera is off for this app.", style: .title2)
        let body = words("To scan, turn on Camera in Settings. You can also pick a picture or type the number.", style: .body)
        let settings = UIButton(type: .system)
        settings.setTitle("Open Settings", for: .normal)
        settings.setTitleColor(appBlue, for: .normal)
        settings.backgroundColor = .white
        settings.titleLabel?.font = .preferredFont(forTextStyle: .headline)
        settings.addTarget(self, action: #selector(openSettings), for: .touchUpInside)
        settings.heightAnchor.constraint(greaterThanOrEqualToConstant: 54).isActive = true
        let stack = UIStackView(arrangedSubviews: [title, body, settings, textButton("Cancel", #selector(cancel))])
        stack.axis = .vertical
        stack.spacing = 16
        stack.translatesAutoresizingMaskIntoConstraints = false
        view.addSubview(stack)
        let g = view.safeAreaLayoutGuide
        NSLayoutConstraint.activate([
            stack.leadingAnchor.constraint(equalTo: g.leadingAnchor, constant: 24),
            stack.trailingAnchor.constraint(equalTo: g.trailingAnchor, constant: -24),
            stack.centerYAnchor.constraint(equalTo: g.centerYAnchor)
        ])
    }

    private func buildCamera() {
        guard let device = AVCaptureDevice.default(.builtInWideAngleCamera, for: .video, position: .back),
              let input = try? AVCaptureDeviceInput(device: device), session.canAddInput(input) else {
            DispatchQueue.main.async { self.answer(["unavailable": "camera"]) }
            return
        }
        self.device = device
        session.beginConfiguration()
        session.sessionPreset = .photo
        session.addInput(input)
        if session.canAddOutput(photoOutput) { session.addOutput(photoOutput) }
        if barcodes {
            let meta = AVCaptureMetadataOutput()
            if session.canAddOutput(meta) {
                session.addOutput(meta)
                meta.setMetadataObjectsDelegate(self, queue: .main)
                let wanted: [AVMetadataObject.ObjectType] = [.ean13, .ean8, .upce, .itf14]
                meta.metadataObjectTypes = wanted.filter { meta.availableMetadataObjectTypes.contains($0) }
            }
        }
        session.commitConfiguration()
        // close-up focus for small barcodes
        if (try? device.lockForConfiguration()) != nil {
            if device.isFocusModeSupported(.continuousAutoFocus) { device.focusMode = .continuousAutoFocus }
            device.unlockForConfiguration()
        }

        let layer = AVCaptureVideoPreviewLayer(session: session)
        layer.videoGravity = .resizeAspectFill
        layer.frame = view.bounds
        view.layer.addSublayer(layer)
        preview = layer

        let top = UIView()
        let bottom = UIView()
        top.backgroundColor = appBlue
        bottom.backgroundColor = appBlue
        for v in [top, bottom] {
            v.translatesAutoresizingMaskIntoConstraints = false
            view.addSubview(v)
        }
        let cancelButton = textButton("Cancel", #selector(cancel))
        torchButton.setTitle("Light", for: .normal)
        torchButton.setTitleColor(.white, for: .normal)
        torchButton.titleLabel?.font = .preferredFont(forTextStyle: .headline)
        torchButton.addTarget(self, action: #selector(toggleTorch), for: .touchUpInside)
        torchButton.isHidden = !device.hasTorch
        torchButton.accessibilityValue = "Off"

        let hint = words(barcodes ? "Point at a barcode, or take a photo of a label." : "Take a photo.", style: .body)
        hint.textAlignment = .center

        shutter.backgroundColor = .white
        shutter.layer.cornerRadius = 36
        shutter.layer.borderWidth = 5
        shutter.layer.borderColor = appBlue.cgColor
        shutter.accessibilityLabel = "Take photo"
        shutter.addTarget(self, action: #selector(takePicture), for: .touchUpInside)
        let ring = UIView()
        ring.layer.cornerRadius = 40
        ring.layer.borderWidth = 3
        ring.layer.borderColor = UIColor.white.cgColor
        ring.isUserInteractionEnabled = false

        for v in [cancelButton, torchButton] {
            v.translatesAutoresizingMaskIntoConstraints = false
            top.addSubview(v)
        }
        for v in [hint, ring, shutter] {
            v.translatesAutoresizingMaskIntoConstraints = false
            bottom.addSubview(v)
        }
        let g = view.safeAreaLayoutGuide
        NSLayoutConstraint.activate([
            top.topAnchor.constraint(equalTo: view.topAnchor),
            top.leadingAnchor.constraint(equalTo: view.leadingAnchor),
            top.trailingAnchor.constraint(equalTo: view.trailingAnchor),
            top.bottomAnchor.constraint(equalTo: cancelButton.bottomAnchor, constant: 8),
            cancelButton.topAnchor.constraint(equalTo: g.topAnchor, constant: 4),
            cancelButton.leadingAnchor.constraint(equalTo: top.leadingAnchor, constant: 20),
            torchButton.centerYAnchor.constraint(equalTo: cancelButton.centerYAnchor),
            torchButton.trailingAnchor.constraint(equalTo: top.trailingAnchor, constant: -20),
            bottom.bottomAnchor.constraint(equalTo: view.bottomAnchor),
            bottom.leadingAnchor.constraint(equalTo: view.leadingAnchor),
            bottom.trailingAnchor.constraint(equalTo: view.trailingAnchor),
            hint.topAnchor.constraint(equalTo: bottom.topAnchor, constant: 16),
            hint.leadingAnchor.constraint(equalTo: bottom.leadingAnchor, constant: 24),
            hint.trailingAnchor.constraint(equalTo: bottom.trailingAnchor, constant: -24),
            shutter.topAnchor.constraint(equalTo: hint.bottomAnchor, constant: 20),
            shutter.centerXAnchor.constraint(equalTo: bottom.centerXAnchor),
            shutter.widthAnchor.constraint(equalToConstant: 72),
            shutter.heightAnchor.constraint(equalToConstant: 72),
            shutter.bottomAnchor.constraint(equalTo: g.bottomAnchor, constant: -12),
            ring.centerXAnchor.constraint(equalTo: shutter.centerXAnchor),
            ring.centerYAnchor.constraint(equalTo: shutter.centerYAnchor),
            ring.widthAnchor.constraint(equalToConstant: 80),
            ring.heightAnchor.constraint(equalToConstant: 80)
        ])
        let session = self.session
        queue.async { session.startRunning() }
    }

    private func answer(_ result: [String: Any]) {
        guard let f = finish else { return }
        finish = nil
        dismiss(animated: true) { f(result) }
    }

    @objc private func cancel() {
        answer(denied ? ["unavailable": "denied"] : ["cancelled": true])
    }

    @objc private func openSettings() {
        if let url = URL(string: UIApplication.openSettingsURLString) { UIApplication.shared.open(url) }
    }

    @objc private func toggleTorch() {
        guard let device = device, device.hasTorch, (try? device.lockForConfiguration()) != nil else { return }
        device.torchMode = device.torchMode == .on ? .off : .on
        torchButton.accessibilityValue = device.torchMode == .on ? "On" : "Off"
        device.unlockForConfiguration()
    }

    @objc private func takePicture() {
        guard finish != nil, photoOutput.connection(with: .video) != nil else { return }
        shutter.isEnabled = false
        if let c = photoOutput.connection(with: .video) {
            if #available(iOS 17.0, *) {
                if c.isVideoRotationAngleSupported(90) { c.videoRotationAngle = 90 }
            } else if c.isVideoOrientationSupported {
                c.videoOrientation = .portrait
            }
        }
        photoOutput.capturePhoto(with: AVCapturePhotoSettings(), delegate: self)
    }

    func photoOutput(_ output: AVCapturePhotoOutput, didFinishProcessingPhoto photo: AVCapturePhoto, error: Error?) {
        let data = error == nil ? photo.fileDataRepresentation() : nil
        DispatchQueue.global(qos: .userInitiated).async {
            var result: [String: Any]?
            if let data = data, let source = CGImageSourceCreateWithData(data as CFData, nil) {
                result = Pictures.normalise(source, png: false)
            }
            DispatchQueue.main.async {
                if let result = result { self.answer(result) } else { self.shutter.isEnabled = true }
            }
        }
    }

    func metadataOutput(_ output: AVCaptureMetadataOutput, didOutput objects: [AVMetadataObject], from connection: AVCaptureConnection) {
        guard finish != nil,
              let code = objects.compactMap({ $0 as? AVMetadataMachineReadableCodeObject }).first,
              let value = code.stringValue else { return }
        let names: [AVMetadataObject.ObjectType: String] = [
            .ean13: "VNBarcodeSymbologyEAN13", .ean8: "VNBarcodeSymbologyEAN8",
            .upce: "VNBarcodeSymbologyUPCE", .itf14: "VNBarcodeSymbologyITF14"
        ]
        UINotificationFeedbackGenerator().notificationOccurred(.success)
        answer(["barcode": value, "symbology": names[code.type] ?? code.type.rawValue])
    }
}

extension NoNonsensePlugin {
    @objc func scan(_ call: CAPPluginCall) { openCamera(call, barcodes: true) }
    @objc func takePhoto(_ call: CAPPluginCall) { openCamera(call, barcodes: false) }

    private func openCamera(_ call: CAPPluginCall, barcodes: Bool) {
        // a phone without a camera, and every simulator
        guard AVCaptureDevice.default(for: .video) != nil else { return call.resolve(["unavailable": "camera"]) }
        let show: (Bool) -> Void = { denied in
            DispatchQueue.main.async {
                guard let host = self.freeViewController() else { return call.reject("Something else is open") }
                let camera = CameraController(barcodes: barcodes, denied: denied) { result in
                    call.resolve(result)
                }
                host.present(camera, animated: true)
            }
        }
        switch AVCaptureDevice.authorizationStatus(for: .video) {
        case .authorized: show(false)
        case .notDetermined: AVCaptureDevice.requestAccess(for: .video) { ok in show(!ok) }
        default: show(true)
        }
    }
}
