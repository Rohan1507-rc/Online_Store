---
name: "Sudhir Super Shop — Design System"
description: "Fresh yellow-and-green instant grocery delivery design system for Sudhir Super Shop, balancing high-speed clarity with warm neighborhood trust."
---

## Overview

Sudhir Super Shop is a 10-minute neighborhood grocery delivery experience inspired by modern Indian quick-commerce. The visual language pairs crisp, high-legibility white surfaces with energetic **Sudhir Green** (`#0C831F`) for primary purchase actions and **Sunburst Yellow** (`#F8CB46`) for promotional highlights, delivery speed badges, and brand warmth.

The design style is **Corporate / Modern Minimalism**: generous breathing room, clean 1px hairline card borders on pure white containers, tabular rupee pricing (`₹`), and zero visual clutter so shoppers can scan categories, add staples in one tap, and track deliveries at a glance.

## Colors

The palette is anchored by **Sudhir Green** for primary CTAs, active states, and live delivery indicators, paired with **Sunburst Yellow** for promotional banners, express-delivery tags, and savings callouts. Light mode is the default canvas, using crisp white product cards (`#FFFFFF`) over a subtle mint-tinted neutral ground (`#F4FBF6`).

- **Brand Green (`brand-green`):** Primary action color for `ADD` buttons, checkout CTAs, and active step indicators.
- **Brand Yellow (`brand-yellow`):** High-visibility accent for 10-minute delivery badges, discount ribbons, and promotional hero banners, always paired with deep charcoal text (`#161D1A`).
- **Semantic Surfaces (`light:` / `dark:`):** Derived tonal roles ensuring WCAG AA contrast across cards, inputs, and status chips.

```yaml
colors:
  brand-green: "#0C831F"
  on-brand-green: "#FFFFFF"
  brand-yellow: "#F8CB46"
  on-brand-yellow: "#161D1A"
  brand-yellow-soft: "#FFF8E1"
  on-brand-yellow-soft: "#3D2E00"
  brand-green-soft: "#E8F5E9"
  on-brand-green-soft: "#003907"
  success: "#0C831F"
  on-success: "#FFFFFF"
  warning: "#B28C00"
  on-warning: "#2A2A2A"
  light:
    primary: "#006714"
    on-primary: "#FFFFFF"
    primary-container: "#0C831F"
    on-primary-container: "#FFFFFF"
    secondary: "#755B00"
    on-secondary: "#FFFFFF"
    secondary-container: "#FDCF4A"
    on-secondary-container: "#3D2E00"
    tertiary: "#A1275E"
    on-tertiary: "#FFFFFF"
    error: "#BA1A1A"
    on-error: "#FFFFFF"
    error-container: "#FFDAD5"
    on-error-container: "#930009"
    background: "#F4FBF6"
    on-background: "#161D1A"
    surface: "#FFFFFF"
    surface-dim: "#D5DCD7"
    surface-bright: "#FFFFFF"
    surface-container-lowest: "#FFFFFF"
    surface-container-low: "#F7FAF8"
    surface-container: "#EFF5F0"
    surface-container-high: "#E3EAE5"
    surface-container-highest: "#DDE4DF"
    on-surface: "#161D1A"
    surface-variant: "#DAE6D3"
    on-surface-variant: "#3F4A3C"
    outline: "#6F7A6A"
    outline-variant: "#DDE4DF"
    inverse-surface: "#2B322F"
    inverse-on-surface: "#ECF2ED"
  dark:
    primary: "#74DD6E"
    on-primary: "#003907"
    primary-container: "#0C831F"
    on-primary-container: "#E0FFD7"
    secondary: "#EDC13D"
    on-secondary: "#3D2E00"
    secondary-container: "#B89100"
    on-secondary-container: "#3B2D00"
    tertiary: "#FFB0C9"
    on-tertiary: "#640035"
    error: "#FFB4AB"
    on-error: "#690004"
    error-container: "#930009"
    on-error-container: "#FFDAD5"
    background: "#0E1512"
    on-background: "#DDE4DF"
    surface: "#161D1A"
    surface-dim: "#0E1512"
    surface-bright: "#343B37"
    surface-container-lowest: "#09100D"
    surface-container-low: "#161D1A"
    surface-container: "#1A211E"
    surface-container-high: "#252B28"
    surface-container-highest: "#2F3633"
    on-surface: "#DDE4DF"
    surface-variant: "#3F4A3C"
    on-surface-variant: "#BECAB7"
    outline: "#889483"
    outline-variant: "#3F4A3C"
    inverse-surface: "#DDE4DF"
    inverse-on-surface: "#2B322F"
```

## Typography

A three-role Google Fonts system pairs **Alata** for approachable, geometric display and section headings with **Instrument Sans** for crisp product titles, weights, and checkout details, plus **Source Code Pro** for order IDs and tabular rupee metrics.

```yaml
typography:
  display-lg:
    fontFamily: "Alata"
    fontSize: 40px
    fontWeight: 400
    lineHeight: 46px
    letterSpacing: -0.5px
  display-lg-mobile:
    fontFamily: "Alata"
    fontSize: 28px
    fontWeight: 400
    lineHeight: 34px
    letterSpacing: -0.25px
  headline-lg:
    fontFamily: "Alata"
    fontSize: 28px
    fontWeight: 400
    lineHeight: 34px
    letterSpacing: -0.25px
  headline-md:
    fontFamily: "Alata"
    fontSize: 22px
    fontWeight: 400
    lineHeight: 28px
    letterSpacing: 0px
  title-lg:
    fontFamily: "Instrument Sans"
    fontSize: 18px
    fontWeight: 600
    lineHeight: 24px
    letterSpacing: 0px
  title-md:
    fontFamily: "Instrument Sans"
    fontSize: 15px
    fontWeight: 600
    lineHeight: 20px
    letterSpacing: 0px
  body-lg:
    fontFamily: "Instrument Sans"
    fontSize: 16px
    fontWeight: 400
    lineHeight: 24px
    letterSpacing: 0px
  body-md:
    fontFamily: "Instrument Sans"
    fontSize: 14px
    fontWeight: 400
    lineHeight: 20px
    letterSpacing: 0px
  label-lg:
    fontFamily: "Instrument Sans"
    fontSize: 14px
    fontWeight: 600
    lineHeight: 18px
    letterSpacing: 0.1px
  label-md:
    fontFamily: "Instrument Sans"
    fontSize: 12px
    fontWeight: 600
    lineHeight: 16px
    letterSpacing: 0.2px
  label-sm:
    fontFamily: "Instrument Sans"
    fontSize: 11px
    fontWeight: 500
    lineHeight: 14px
    letterSpacing: 0.2px
  mono-md:
    fontFamily: "Source Code Pro"
    fontSize: 13px
    fontWeight: 600
    lineHeight: 18px
    letterSpacing: 0px
```

## Layout & Spacing

Desktop uses a **1280px max-width centered container** with `24px` page margins and a `16px`–`24px` grid gutter. Mobile (`390px`) uses a **fluid single-column or 2-column product grid** with `16px` horizontal margins and a sticky bottom cart/navigation bar. Every spacing step is a multiple of `4px` on an `8px` primary rhythm.

```yaml
spacing:
  gutter-xs: 4px
  gutter-sm: 8px
  gutter-md: 16px
  gutter-lg: 24px
  gutter-xl: 32px
  section: 40px
  page-margin: 24px
```

## Elevation & Depth

Hierarchy relies on **tonal surface contrast and crisp 1px hairline outlines** (`outline-variant`) rather than heavy drop shadows. Product cards sit on pure white (`surface`) against the soft mint-neutral page ground (`background`), with subtle hover border emphasis (`brand-green`) and a soft ambient shadow reserved strictly for sticky headers, floating cart drawers, and bottom bars.

## Shapes

Friendly, approachable rounded rectangles define the commerce shell: `8px` (`DEFAULT`) for `ADD` buttons and quantity steppers, `12px` (`md`) for product cards and input fields, `16px` (`lg`) for promotional banners and summary panels, and `full` pills for category chips and delivery-time badges.

```yaml
rounded:
  sm: 6px
  DEFAULT: 8px
  md: 12px
  lg: 16px
  xl: 20px
  full: 9999px
```

## Motion & Micro-interaction

Interactions feel snappy and responsive—matching the promise of 10-minute delivery. Button presses and `ADD` → `+ 1 -` stepper transitions resolve in `120ms`, while drawers and modals enter in `220ms` with smooth deceleration. Only `transform`, `opacity`, and `color` are animated.

```yaml
motion:
  state-change:
    duration: 120ms
    delay: 0ms
    timingFunction: ease-out
  surface-enter:
    duration: 220ms
    delay: 0ms
    timingFunction: cubic-bezier(0.2, 0, 0, 1)
  surface-exit:
    duration: 150ms
    delay: 0ms
    timingFunction: cubic-bezier(0.3, 0, 1, 1)
```

## Voice & Content Strategy

- **Tone:** Warm, brisk, and practical—like a trusted neighborhood grocer who delivers in minutes. No corporate buzzwords.
- **Capitalisation:** Sentence case for headings, labels, and chips; uppercase reserved only for compact `ADD` buttons or short discount tags (`20% OFF`).
- **Pricing & Units:** Always use the Indian Rupee symbol (`₹`) with tabular numerals and clear pack weights (`500 g`, `1 L`, `12 pcs`).
- **Actions:** Verb-led and outcome-specific (`Add to Cart`, `Proceed to Checkout`, `Track Live Order`, `Reorder Items`).

## Components

Component implementations live as individual HTML sticker sheet files in
`components/`. Each file contains the canonical, styled HTML components with
`<!-- COMPONENT: name -->` comment markers. Read each file before use.

- **Badge** → `@components/badge.html` — `badge-numeric`, `badge-dot`
- **Button** → `@components/button.html` — `button-primary`, `button-icon`, `button-with-icon`
- **Card** → `@components/card.html` — `card-elevated`, `card-action`, `card-interactive`, `card-interactive-2`
- **Searchbar** → `@components/searchbar.html` — `searchbar-standard`, `searchbar-with-suggestions`
- **Stepper** → `@components/stepper.html` — `stepper-standard`, `stepper-invalid`
