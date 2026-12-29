//
//  ContentView.swift
//  hitohude-hero
//
//  ゲーム(WebView)と、画面最下部のバナー広告を並べる。
//

import SwiftUI
import UIKit
import CoreText

struct ContentView: View {
    @State private var gameReady = false
    @ObservedObject private var trackingIntro = TrackingIntro.shared
    @Environment(\.scenePhase) private var scenePhase

    /// バナー枠を出すか(広告を設定済み、またはデバッグ端末でテストモード表示をするとき)。
    private var showsBanner: Bool { AppConfig.adsEnabled || DebugDeviceConfig.isDebugDevice }

    var body: some View {
        ZStack {
            VStack(spacing: 0) {
                GameWebView(onReady: { gameReady = true })
                if showsBanner {
                    AdBannerView(adUnitID: AppConfig.bannerAdUnitID)
                        .frame(height: 50)
                }
            }
            .background(Color.hhBackground)
            // 上端のセーフエリア(ノッチ等)はゲーム側の CSS(env(safe-area-inset-top))で避ける
            .ignoresSafeArea(.container, edges: .top)

            if !gameReady {
                SplashView()
                    .transition(.opacity)
                    .ignoresSafeArea()
            }

            if trackingIntro.isPresented {
                TrackingIntroView(onNext: trackingIntro.proceed)
                    .transition(.opacity)
            }

            // アプリスイッチャーのスクリーンショットにゲーム画面を映さない
            if scenePhase != .active {
                Color.hhBackground.ignoresSafeArea()
            }
        }
        .animation(.easeOut(duration: 0.5), value: gameReady)
        .animation(.easeOut(duration: 0.25), value: trackingIntro.isPresented)
        .onAppear { UIApplication.shared.isIdleTimerDisabled = true }
        .task {
            // 何らかの理由で appReady が届かなくても、スプラッシュで固まらないようにする
            try? await Task.sleep(nanoseconds: 8_000_000_000)
            gameReady = true
        }
    }
}

// MARK: - Splash Screen

struct SplashView: View {
    var body: some View {
        ZStack {
            Color.hhBackground.ignoresSafeArea()
            VStack(spacing: 20) {
                if let image = Bundle.main.appIcon {
                    Image(uiImage: image)
                        .resizable()
                        .scaledToFit()
                        .frame(width: 110, height: 110)
                        .clipShape(RoundedRectangle(cornerRadius: 24, style: .continuous))
                        .shadow(color: .black.opacity(0.6), radius: 24)
                }
                // ゲームと同じドットのフォントで「NOW LOADING」。下で四角いドットが順に光る
                Text("NOW LOADING")
                    .font(DotFont.font(size: 16))
                    .foregroundColor(Color(red: 0.95, green: 0.9, blue: 0.78).opacity(0.75))
                    .kerning(2)
                PixelDots()
            }
        }
    }
}

/// 四角いドットが3つ、左から順に光る(ドット絵風の読み込み表示)
private struct PixelDots: View {
    private let gold = Color(red: 1.0, green: 0.886, blue: 0.478)
    var body: some View {
        TimelineView(.periodic(from: .now, by: 0.22)) { ctx in
            let step = Int(ctx.date.timeIntervalSinceReferenceDate / 0.22) % 4 // 0〜2: そのドットが光る / 3: 全部消える
            HStack(spacing: 10) {
                ForEach(0..<3, id: \.self) { i in
                    Rectangle()
                        .fill(i <= step && step < 3 ? gold : gold.opacity(0.2))
                        .frame(width: 10, height: 10)
                }
            }
        }
    }
}

/// ゲームと同じドットのフォント(DotGothic16)。アプリに同梱した ttf を、はじめて使うときに登録する
private enum DotFont {
    private static let registered: Bool = {
        guard let url = Bundle.main.url(forResource: "DotGothic16-Regular", withExtension: "ttf") else { return false }
        return CTFontManagerRegisterFontsForURL(url as CFURL, .process, nil)
    }()
    static func font(size: CGFloat) -> Font {
        _ = registered
        return UIFont(name: "DotGothic16-Regular", size: size) != nil ? .custom("DotGothic16-Regular", size: size) : .system(size: size, design: .monospaced)
    }
}

private extension Bundle {
    /// アプリアイコン(appiconset は UIImage(named:) で取れないことがあるため Info.plist も辿る)。
    var appIcon: UIImage? {
        if let img = UIImage(named: "AppIcon") { return img }
        guard let icons = infoDictionary?["CFBundleIcons"] as? [String: Any],
              let primary = icons["CFBundlePrimaryIcon"] as? [String: Any] else { return nil }
        if let name = primary["CFBundleIconName"] as? String, let img = UIImage(named: name) { return img }
        if let files = primary["CFBundleIconFiles"] as? [String] { return files.reversed().compactMap { UIImage(named: $0) }.first }
        return nil
    }
}

#Preview {
    ContentView()
}
