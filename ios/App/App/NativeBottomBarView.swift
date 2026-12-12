import UIKit

/* Farbwerte 1:1 aus src/app/globals.css uebernommen (--app-surface1,
   --app-gold, --app-text3, --app-text), getrennt nach hell/dunkel - siehe
   dortige :root und @media (prefers-color-scheme: dark) / [data-theme="dark"]
   Bloecke. */
private struct BarColors {
    let surface: UIColor
    let gold: UIColor
    let text: UIColor
    let text3: UIColor
    let blurStyle: UIBlurEffect.Style

    static let light = BarColors(
        surface: UIColor(red: 0xed / 255, green: 0xe8 / 255, blue: 0xdf / 255, alpha: 0.90),
        gold: UIColor(red: 0xa0 / 255, green: 0x78 / 255, blue: 0x20 / 255, alpha: 1),
        text: UIColor(red: 0x1a / 255, green: 0x14 / 255, blue: 0x08 / 255, alpha: 1),
        text3: UIColor(red: 0x7a / 255, green: 0x6a / 255, blue: 0x50 / 255, alpha: 1),
        blurStyle: .systemUltraThinMaterialLight
    )

    static let dark = BarColors(
        surface: UIColor(red: 0x17 / 255, green: 0x17 / 255, blue: 0x1f / 255, alpha: 0.85),
        gold: UIColor(red: 0xC9 / 255, green: 0xA2 / 255, blue: 0x3C / 255, alpha: 1),
        text: UIColor(red: 0xf1 / 255, green: 0xec / 255, blue: 0xe2 / 255, alpha: 1),
        text3: UIColor(red: 0x8a / 255, green: 0x8a / 255, blue: 0xa0 / 255, alpha: 1),
        blurStyle: .systemUltraThinMaterialDark
    )
}

/* Woher ein Tab sein Icon bekommt: entweder ein SF-Symbol-Paar (aktiv/
   inaktiv), oder - fuer Namaz, wofuer es kein passendes SF-Symbol gibt -
   ein eigenes Template-Image-Asset (NamazIcon.imageset), dessen Tint sich
   nur ueber die Farbe aendert, nicht ueber ein zweites Bild. */
private enum IconSource {
    case symbol(active: String, inactive: String)
    case asset(name: String)

    func image(active: Bool) -> UIImage? {
        switch self {
        case .symbol(let activeName, let inactiveName):
            let name = active ? activeName : inactiveName
            let config = UIImage.SymbolConfiguration(pointSize: 21, weight: active ? .semibold : .regular)
            return UIImage(systemName: name, withConfiguration: config)
        case .asset(let name):
            return UIImage(named: name)?.withRenderingMode(.alwaysTemplate)
        }
    }
}

/* Ein Tab, einmal fuer die ausgeklappte Icon-Reihe UND fuer die
   Menue-Zeile beim Antippen des eingeklappten Icons - beide greifen auf
   dieselbe Liste zurueck, damit niemand vergessen wird, wenn sich mal
   etwas an den Tabs aendert. */
private struct TabSpec {
    let id: String
    let label: String
    let iconSource: IconSource
}

private let TAB_SPECS: [TabSpec] = [
    TabSpec(id: "namaz", label: "Zikr", iconSource: .symbol(active: "book.fill", inactive: "book")),
    TabSpec(id: "termine", label: "Termine", iconSource: .symbol(active: "calendar.circle.fill", inactive: "calendar")),
    TabSpec(id: "home", label: "Start", iconSource: .symbol(active: "house.fill", inactive: "house")),
    TabSpec(id: "fahrt", label: "Fahrt", iconSource: .symbol(active: "car.fill", inactive: "car")),
    TabSpec(id: "profil", label: "Profil", iconSource: .symbol(active: "person.fill", inactive: "person")),
]

/* Instagram-Stil: reine Icon-Reihe ohne Textlabel, kein schwebender
   Start-Knopf - nur die Form (umrandet/gefuellt) und die Farbe zeigen,
   welcher Tab aktiv ist. Alle 5 Tabs (inkl. Start) werden gleich
   behandelt, keine Sonderrolle mehr fuer die Mitte. */
private final class TabButtonView: UIControl {
    let tabId: String
    private let iconSource: IconSource
    private let icon = UIImageView()
    private(set) var isActiveTab = false

    init(spec: TabSpec) {
        self.tabId = spec.id
        self.iconSource = spec.iconSource
        super.init(frame: .zero)
        translatesAutoresizingMaskIntoConstraints = false
        isAccessibilityElement = true
        accessibilityLabel = spec.label

        icon.translatesAutoresizingMaskIntoConstraints = false
        icon.contentMode = .scaleAspectFit
        icon.isUserInteractionEnabled = false
        addSubview(icon)

        NSLayoutConstraint.activate([
            icon.centerXAnchor.constraint(equalTo: centerXAnchor),
            icon.centerYAnchor.constraint(equalTo: centerYAnchor),
            icon.widthAnchor.constraint(equalToConstant: 25),
            icon.heightAnchor.constraint(equalToConstant: 25),
        ])

        // Verhindert einen kurzen Blanko-Blitz vor dem ersten setState()-Aufruf
        // aus JS - wird gleich danach ohnehin mit den echten Werten ueberschrieben.
        setActive(false, colors: .light)
    }

    required init?(coder: NSCoder) {
        fatalError("init(coder:) is not supported")
    }

    func setActive(_ active: Bool, colors: BarColors) {
        isActiveTab = active
        icon.image = iconSource.image(active: active)
        icon.tintColor = active ? colors.gold : colors.text3
    }
}

/* Eine Zeile im aufklappenden Menue (Icon + Beschriftung) - im Gegensatz
   zu TabButtonView mit Text, weil hier kein direkter Vergleich zu einer
   Nachbar-Kachel besteht, der die Bedeutung sonst aus der Position allein
   erschliessen liesse. */
private final class MenuRowView: UIControl {
    let tabId: String
    private let iconSource: IconSource
    private let icon = UIImageView()
    private let label = UILabel()

    init(spec: TabSpec) {
        self.tabId = spec.id
        self.iconSource = spec.iconSource
        super.init(frame: .zero)
        translatesAutoresizingMaskIntoConstraints = false
        isAccessibilityElement = true
        accessibilityLabel = spec.label

        icon.translatesAutoresizingMaskIntoConstraints = false
        icon.contentMode = .scaleAspectFit
        icon.isUserInteractionEnabled = false

        label.translatesAutoresizingMaskIntoConstraints = false
        label.text = spec.label
        label.font = .systemFont(ofSize: 15, weight: .semibold)
        label.isUserInteractionEnabled = false

        addSubview(icon)
        addSubview(label)

        NSLayoutConstraint.activate([
            heightAnchor.constraint(equalToConstant: 46),
            icon.leadingAnchor.constraint(equalTo: leadingAnchor, constant: 14),
            icon.centerYAnchor.constraint(equalTo: centerYAnchor),
            icon.widthAnchor.constraint(equalToConstant: 20),
            icon.heightAnchor.constraint(equalToConstant: 20),
            label.leadingAnchor.constraint(equalTo: icon.trailingAnchor, constant: 11),
            label.trailingAnchor.constraint(lessThanOrEqualTo: trailingAnchor, constant: -14),
            label.centerYAnchor.constraint(equalTo: centerYAnchor),
        ])

        setActive(false, colors: .light)
    }

    required init?(coder: NSCoder) {
        fatalError("init(coder:) is not supported")
    }

    func setActive(_ active: Bool, colors: BarColors) {
        icon.image = iconSource.image(active: active)
        icon.tintColor = active ? colors.gold : colors.text3
        label.textColor = active ? colors.gold : colors.text
    }
}

/* Schwebende, komplett abgerundete Pille (Instagram-Stil) statt einer
   randlosen, am unteren Rand klebenden Leiste: Abstand zu allen Seiten
   (siehe Konstanten in NativeBottomBarPlugin.attach), Schatten statt
   einer oberen Trennlinie zeigt die Erhebung ueber dem Inhalt.

   Testballon auf Nutzerwunsch (siehe BottomNav.tsx fuer die Web-Fassung):
   klappt beim Runterscrollen zu einem einzelnen, rechtsbuendigen Icon
   zusammen (gleiche Schwelle wie im Web, ueber setCollapsed() von JS aus
   gemeldet), Antippen morpht ein Menue mit allen 5 Zielen auf. Die
   urspruengliche volle Pille bleibt eine eigene Sub-View ("pill") *innerhalb*
   dieser View, damit sie ihre Breite per Constraint-Umschaltung aendern
   kann, ohne dass das umschliessende NativeBottomBarPlugin von der
   Collapse-Logik wissen muss - dessen Constraints (volle Breite minus
   Rand) bleiben unveraendert, nur der Inhalt darin schrumpft. */
final class NativeBottomBarView: UIView {
    static let height: CGFloat = 64
    private static let collapsedSize: CGFloat = 56

    private let pill = UIView()
    private let blur = UIVisualEffectView()
    private let stack = UIStackView()
    private let fabIcon = UIImageView()
    private let menu = UIView()
    private let menuStack = UIStackView()

    private var tabButtons: [TabButtonView] = []
    private var menuRows: [MenuRowView] = []
    private var colors: BarColors = .light

    private var pillLeadingConstraint: NSLayoutConstraint!
    private var pillTopConstraint: NSLayoutConstraint!
    private var pillWidthConstraint: NSLayoutConstraint!
    private var pillHeightConstraint: NSLayoutConstraint!

    private(set) var isCollapsed = false
    private var isMenuOpen = false

    var onTabTapped: ((String) -> Void)?

    override init(frame: CGRect) {
        super.init(frame: frame)
        translatesAutoresizingMaskIntoConstraints = false
        clipsToBounds = false // Schatten/Menue duerfen ueber die Pillen-Grenze hinausragen

        pill.translatesAutoresizingMaskIntoConstraints = false
        pill.clipsToBounds = false
        pill.layer.shadowColor = UIColor.black.cgColor
        pill.layer.shadowOffset = CGSize(width: 0, height: 8)
        pill.layer.shadowRadius = 20
        pill.layer.shadowOpacity = 0.28
        addSubview(pill)

        blur.translatesAutoresizingMaskIntoConstraints = false
        blur.layer.cornerRadius = Self.height / 2
        blur.clipsToBounds = true
        pill.addSubview(blur)

        stack.translatesAutoresizingMaskIntoConstraints = false
        stack.axis = .horizontal
        stack.distribution = .fillEqually
        pill.addSubview(stack)

        fabIcon.translatesAutoresizingMaskIntoConstraints = false
        fabIcon.contentMode = .scaleAspectFit
        fabIcon.alpha = 0
        fabIcon.isUserInteractionEnabled = false
        // Startseiten-Symbol auf Nutzerwunsch statt eines generischen
        // Menue-/Hamburger-Icons - gleiche Wahl wie im Web (BottomNav.tsx).
        fabIcon.image = UIImage(
            systemName: "house.fill",
            withConfiguration: UIImage.SymbolConfiguration(pointSize: 18, weight: .semibold)
        )
        pill.addSubview(fabIcon)

        for spec in TAB_SPECS {
            let button = TabButtonView(spec: spec)
            button.addTarget(self, action: #selector(handleTabTap(_:)), for: .touchUpInside)
            tabButtons.append(button)
            stack.addArrangedSubview(button)
        }

        // Expandiert: Pille fuellt die ganze (vom Plugin vorgegebene) Breite
        // und Hoehe. Eingeklappt: Pille wird ein 56x56-Quadrat, rechtsbuendig
        // am unteren Rand - cornerRadius 28 macht daraus erst dann einen
        // echten Kreis statt eines 56x64-Ovals (Hoehe muss also mitschrumpfen,
        // nicht nur die Breite).
        pillLeadingConstraint = pill.leadingAnchor.constraint(equalTo: leadingAnchor)
        pillTopConstraint = pill.topAnchor.constraint(equalTo: topAnchor)
        pillWidthConstraint = pill.widthAnchor.constraint(equalToConstant: Self.collapsedSize)
        pillHeightConstraint = pill.heightAnchor.constraint(equalToConstant: Self.collapsedSize)
        pillWidthConstraint.isActive = false
        pillHeightConstraint.isActive = false

        NSLayoutConstraint.activate([
            pillLeadingConstraint,
            pillTopConstraint,
            pill.trailingAnchor.constraint(equalTo: trailingAnchor),
            pill.bottomAnchor.constraint(equalTo: bottomAnchor),

            blur.topAnchor.constraint(equalTo: pill.topAnchor),
            blur.leadingAnchor.constraint(equalTo: pill.leadingAnchor),
            blur.trailingAnchor.constraint(equalTo: pill.trailingAnchor),
            blur.bottomAnchor.constraint(equalTo: pill.bottomAnchor),

            stack.topAnchor.constraint(equalTo: pill.topAnchor),
            stack.leadingAnchor.constraint(equalTo: pill.leadingAnchor, constant: 12),
            stack.trailingAnchor.constraint(equalTo: pill.trailingAnchor, constant: -12),
            stack.bottomAnchor.constraint(equalTo: pill.bottomAnchor),

            fabIcon.centerXAnchor.constraint(equalTo: pill.centerXAnchor),
            fabIcon.centerYAnchor.constraint(equalTo: pill.centerYAnchor),
            fabIcon.widthAnchor.constraint(equalToConstant: 22),
            fabIcon.heightAnchor.constraint(equalToConstant: 22),
        ])

        // Menue: eigenstaendiger Hintergrund+Schatten direkt auf der Layer
        // (statt Blur-Subview), damit abgerundete Ecken und Schatten sich
        // nicht gegenseitig per clipsToBounds ausschliessen.
        menu.translatesAutoresizingMaskIntoConstraints = false
        menu.layer.cornerRadius = 18
        menu.layer.shadowColor = UIColor.black.cgColor
        menu.layer.shadowOffset = CGSize(width: 0, height: 10)
        menu.layer.shadowRadius = 24
        menu.layer.shadowOpacity = 0.26
        menu.alpha = 0
        menu.isHidden = true
        menu.transform = CGAffineTransform(scaleX: 0.3, y: 0.3).concatenating(CGAffineTransform(translationX: 16, y: 16))
        addSubview(menu)

        menuStack.translatesAutoresizingMaskIntoConstraints = false
        menuStack.axis = .vertical
        // "fill" statt "fillEqually": jede Zeile bringt mit ihrer eigenen
        // 46pt-Hoehenconstraint schon eine feste Groesse mit - fillEqually
        // wuerde versuchen, die Stack-Hoehe gleichmaessig auf alle Zeilen
        // aufzuteilen und mit dieser festen Hoehe in Konflikt geraten.
        menuStack.distribution = .fill
        menu.addSubview(menuStack)

        for spec in TAB_SPECS {
            let row = MenuRowView(spec: spec)
            row.addTarget(self, action: #selector(handleMenuRowTap(_:)), for: .touchUpInside)
            menuRows.append(row)
            menuStack.addArrangedSubview(row)
        }

        NSLayoutConstraint.activate([
            menu.trailingAnchor.constraint(equalTo: pill.trailingAnchor),
            menu.bottomAnchor.constraint(equalTo: pill.topAnchor, constant: -12),
            menu.widthAnchor.constraint(equalToConstant: 180),

            menuStack.topAnchor.constraint(equalTo: menu.topAnchor, constant: 6),
            menuStack.leadingAnchor.constraint(equalTo: menu.leadingAnchor, constant: 6),
            menuStack.trailingAnchor.constraint(equalTo: menu.trailingAnchor, constant: -6),
            menuStack.bottomAnchor.constraint(equalTo: menu.bottomAnchor, constant: -6),
        ])

        let fabTap = UITapGestureRecognizer(target: self, action: #selector(handleFabTap))
        // Sonst schluckt die Geste die Beruehrung, bevor sie die Tab-Knoepfe
        // darunter erreicht (cancelsTouchesInView ist sonst per Default true) -
        // handleFabTap() selbst ignoriert den Tap ohnehin, solange nicht
        // eingeklappt ist, Mehrfachausloesung ist also unproblematisch.
        fabTap.cancelsTouchesInView = false
        pill.addGestureRecognizer(fabTap)

        applyColors()
    }

    required init?(coder: NSCoder) {
        fatalError("init(coder:) is not supported")
    }

    /* "menu" darf per clipsToBounds=false sichtbar ueber die eigenen Grenzen
       hinausragen (ueber der eingeklappten Pille), aber UIKits Standard-
       Hit-Testing liefert fuer Beruehrungen ausserhalb der eigenen Bounds
       trotzdem nil, BEVOR es ueberhaupt Subviews prueft - clipsToBounds
       wirkt nur aufs Zeichnen, nicht aufs Antippen. Ohne diese Weiterleitung
       waeren die Menue-Zeilen nur sichtbar, aber nicht antippbar. */
    override func hitTest(_ point: CGPoint, with event: UIEvent?) -> UIView? {
        if !menu.isHidden {
            let menuPoint = convert(point, to: menu)
            if let hit = menu.hitTest(menuPoint, with: event) {
                return hit
            }
        }
        return super.hitTest(point, with: event)
    }

    private func applyColors() {
        blur.effect = UIBlurEffect(style: colors.blurStyle)
        backgroundColor = .clear
        // Farb-Tint ueber dem Blur, entspricht color-mix(... --app-surface1 94%, transparent) im Web.
        blur.contentView.backgroundColor = colors.surface
        fabIcon.tintColor = colors.gold
        menu.backgroundColor = colors.surface

        for button in tabButtons {
            button.setActive(button.isActiveTab, colors: colors)
        }
        for row in menuRows {
            row.setActive(false, colors: colors)
        }
    }

    func setTheme(dark: Bool) {
        colors = dark ? .dark : .light
        applyColors()
    }

    func setState(activeTab: String) {
        for button in tabButtons {
            button.setActive(button.tabId == activeTab, colors: colors)
        }
        for row in menuRows {
            row.setActive(row.tabId == activeTab, colors: colors)
        }
    }

    /* Von BottomNav.tsx ueber dieselbe Scroll-Schwelle wie die Web-Fassung
       aufgerufen (>40px). Klappt die Pille rechtsbuendig zu einem Kreis
       zusammen und blendet Icon-Reihe/FAB-Haussymbol gegenseitig aus. */
    func setCollapsed(_ collapsed: Bool) {
        guard collapsed != isCollapsed else { return }
        isCollapsed = collapsed
        if !collapsed && isMenuOpen {
            setMenuOpen(false, animated: false)
        }
        // Waehrend eingeklappt duerfen die (unsichtbaren) Tab-Knoepfe keine
        // Taps abfangen, die eigentlich dem FAB-Tap-Gesture gelten.
        stack.isUserInteractionEnabled = !collapsed

        pillLeadingConstraint.isActive = !collapsed
        pillTopConstraint.isActive = !collapsed
        pillWidthConstraint.isActive = collapsed
        pillHeightConstraint.isActive = collapsed
        blur.layer.cornerRadius = collapsed ? Self.collapsedSize / 2 : Self.height / 2

        UIView.animate(
            withDuration: 0.42,
            delay: 0,
            usingSpringWithDamping: 0.82,
            initialSpringVelocity: 0,
            options: [.curveEaseInOut],
            animations: {
                self.layoutIfNeeded()
                self.stack.alpha = collapsed ? 0 : 1
                self.fabIcon.alpha = collapsed ? 1 : 0
            }
        )
    }

    private func setMenuOpen(_ open: Bool, animated: Bool) {
        isMenuOpen = open
        if open { menu.isHidden = false }
        let apply = {
            self.menu.alpha = open ? 1 : 0
            self.menu.transform = open
                ? .identity
                : CGAffineTransform(scaleX: 0.3, y: 0.3).concatenating(CGAffineTransform(translationX: 16, y: 16))
        }
        if animated {
            UIView.animate(withDuration: 0.26, delay: 0, options: [.curveEaseOut], animations: apply) { _ in
                if !open { self.menu.isHidden = true }
            }
        } else {
            apply()
            menu.isHidden = !open
        }
    }

    @objc private func handleFabTap() {
        guard isCollapsed else { return }
        setMenuOpen(!isMenuOpen, animated: true)
    }

    @objc private func handleTabTap(_ sender: TabButtonView) {
        onTabTapped?(sender.tabId)
    }

    @objc private func handleMenuRowTap(_ sender: MenuRowView) {
        setMenuOpen(false, animated: true)
        onTabTapped?(sender.tabId)
    }
}
