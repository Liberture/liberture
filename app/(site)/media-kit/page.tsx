"use client"
import { useLocale, useTranslations as useUiCopy } from "next-intl"
import NextImage from 'next/image'

import { PILLAR_IDS, type PillarId } from '@/lib/constants/pillars'
import { pillarColors, generatePillarsOverviewSVG, generateLogoSVG, generateWordmarkSVG, generateLockupSVG, generateBannerSVG, generateIconSVG } from '@/lib/brand-assets'
import { PILLAR_ICON_MAP } from '@/lib/constants/pillar-icons'
import { HelpTooltip } from "@/components/ui/tooltip"
import { useState, useCallback } from 'react'
import { Download, Copy, Check, Package, Image, Type, Palette, FileText, Monitor, Layers, FileJson } from 'lucide-react'
import { LandingSection } from '../(landing)/landing-section'
import { LibertureLogo, LibertureLogoStatic } from '@/components/branding/LibertureLogo'
import { Button } from '@/components/ui/button'

// ---------------------------------------------------------------------------
// Data
// ---------------------------------------------------------------------------

const BRAND_COLORS = [
  { nameKey: 'assetBackground', hex: '#0a0a0a', rgb: '10, 10, 10', useKey: 'assetMainBackgroundColor' },
  { nameKey: 'assetCard', hex: '#0f0f0f', rgb: '15, 15, 15', useKey: 'assetCardBackgrounds' },
  { nameKey: 'assetBorder', hex: '#1a1a1a', rgb: '26, 26, 26', useKey: 'assetBordersAndDividers' },
  { nameKey: 'assetTextPrimary', hex: '#ffffff', rgb: '255, 255, 255', useKey: 'assetMainText' },
  { nameKey: 'assetTextMuted', hex: '#999999', rgb: '153, 153, 153', useKey: 'assetSecondaryText' },
] as const

const LOGO_SIZES = [
  { size: 32, label: '32px', descKey: 'assetFavicon' },
  { size: 48, label: '48px', descKey: 'assetSmall' },
  { size: 64, label: '64px', descKey: 'assetMedium' },
  { size: 128, label: '128px', descKey: 'assetLarge' },
  { size: 256, label: '256px', descKey: 'assetXl' },
  { size: 512, label: '512px', descKey: 'assetPrint' },
] as const

const BANNER_CONFIGS = [
  { id: 'og', nameKey: 'assetOpenGraph', width: 1200, height: 630, descKey: 'assetLinkPreviewsFacebookDiscordSlack' },
  { id: 'twitter', nameKey: 'assetTwitterXBanner', width: 1500, height: 500, descKey: 'assetProfileHeaderBanner' },
  { id: 'linkedin', nameKey: 'assetLinkedinBanner', width: 1584, height: 396, descKey: 'assetCompanyPageCover' },
  { id: 'instagram', nameKey: 'assetInstagramPost', width: 1080, height: 1080, descKey: 'assetSquarePostFormat' },
  { id: 'youtube', nameKey: 'assetYoutubeBanner', width: 2560, height: 1440, descKey: 'assetChannelArtBanner' },
  { id: 'facebook', nameKey: 'assetFacebookCover', width: 820, height: 312, descKey: 'assetPageCoverPhoto' },
  { id: 'pinterest', nameKey: 'assetPinterestPin', width: 1000, height: 1500, descKey: 'assetStandardPinFormat' },
  { id: 'discord', nameKey: 'assetDiscordBanner', width: 960, height: 540, descKey: 'assetServerBannerImage' },
] as const

const PILLAR_ICON_DATA = pillarColors.map(({ id, hex }) => ({ id, color: hex, Icon: PILLAR_ICON_MAP[id], file: `/media-kit/pillars/${id}.svg` }))

const STATIC_ASSETS = [
  { nameKey: 'assetLogoTransparent', file: '/media-kit/logos/liberture-logo-static.svg', dims: '512 x 512', w: 512, h: 512 },
  { nameKey: 'assetLogoDarkBg', file: '/media-kit/logos/liberture-logo-dark-bg.svg', dims: '512 x 512', w: 512, h: 512 },
  { nameKey: 'assetWordmarkWhite', file: '/media-kit/wordmarks/liberture-wordmark-white.svg', dims: '400 x 80', w: 400, h: 80 },
  { nameKey: 'assetWordmarkGradient', file: '/media-kit/wordmarks/liberture-wordmark-gradient.svg', dims: '400 x 80', w: 400, h: 80 },
  { nameKey: 'assetLockupHorizontal', file: '/media-kit/lockups/liberture-lockup-horizontal.svg', dims: '460 x 100', w: 460, h: 100 },
  { nameKey: 'assetLockupVertical', file: '/media-kit/lockups/liberture-lockup-vertical.svg', dims: '240 x 220', w: 240, h: 220 },
  { nameKey: 'assetAppIcon', file: '/media-kit/icons/liberture-icon-512.svg', dims: '512 x 512', w: 512, h: 512 },
  { nameKey: 'assetPillarsOverview', file: '/media-kit/pillars/liberture-pillars-overview.svg', dims: '1200 x 320', w: 1200, h: 320 },
  { nameKey: 'assetDesignTokens', file: '/media-kit/liberture-design-tokens.json', dims: 'JSON', w: 0, h: 0 },
] as const

const ICON_SIZES = [
  { size: 16, name: 'favicon-16' },
  { size: 32, name: 'favicon-32' },
  { size: 48, name: 'icon-48' },
  { size: 64, name: 'icon-64' },
  { size: 128, name: 'icon-128' },
  { size: 192, name: 'icon-192' },
  { size: 512, name: 'icon-512' },
  { size: 1024, name: 'icon-1024' },
]



// ---------------------------------------------------------------------------
// Download helpers
// ---------------------------------------------------------------------------

function downloadSVG(svgString: string, filename: string) {
  const blob = new Blob([svgString], { type: 'image/svg+xml' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  document.body.removeChild(a)
  URL.revokeObjectURL(url)
}

function downloadPNG(svgString: string, filename: string, width: number, height: number, scale = 2) {
  const canvas = document.createElement('canvas')
  canvas.width = width * scale
  canvas.height = height * scale
  const ctx = canvas.getContext('2d')
  if (!ctx) return

  const img = new window.Image()
  const blob = new Blob([svgString], { type: 'image/svg+xml' })
  const url = URL.createObjectURL(blob)

  img.onload = () => {
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height)
    URL.revokeObjectURL(url)

    canvas.toBlob((pngBlob) => {
      if (!pngBlob) return
      const pngUrl = URL.createObjectURL(pngBlob)
      const a = document.createElement('a')
      a.href = pngUrl
      a.download = filename
      document.body.appendChild(a)
      a.click()
      document.body.removeChild(a)
      URL.revokeObjectURL(pngUrl)
    }, 'image/png')
  }
  img.src = url
}

async function downloadStaticSVGAsPNG(svgUrl: string, filename: string, width: number, height: number, scale = 2) {
  try {
    const res = await fetch(svgUrl)
    const svgString = await res.text()
    downloadPNG(svgString, filename, width, height, scale)
  } catch {
    // Fallback: open file in new tab
    window.open(svgUrl, '_blank')
  }
}

// ---------------------------------------------------------------------------
// Components
// ---------------------------------------------------------------------------

function SectionTitle({ icon: Icon, title }: { icon: React.ElementType; title: string }) {
  return (
    <div className="flex items-center gap-3 mb-8">
      <div className="p-2 rounded-lg bg-primary/10 text-primary">
        <Icon className="h-5 w-5" />
      </div>
      <h2 className="text-3xl font-bold">{title}</h2>
    </div>
  )
}

function DownloadButton({ onClick, label, variant = 'svg' }: { onClick: () => void; label: string; variant?: 'svg' | 'png' | 'both' }) {
  return (
    <Button variant="outline" className="gap-2" onClick={onClick}>
      <Download className="h-4 w-4" />
      {label}
      {variant !== 'both' && (
        <span className="text-xs text-muted-foreground uppercase ml-1">{variant}</span>
      )}
    </Button>
  )
}

function DownloadLink({ href, label, dims, onPNG }: { href: string; label: string; dims?: string; onPNG?: () => void }) {
  return (
    <div className="flex items-center gap-3 p-3 rounded-lg bg-background">
      <Download className="h-4 w-4 text-muted-foreground shrink-0" />
      <span className="text-sm font-medium flex-1">{label}</span>
      {dims && <span className="text-xs text-muted-foreground mr-2">{dims}</span>}
      <a href={href} download className="text-xs font-medium px-2 py-1 rounded bg-card hover:bg-primary/20 transition-colors">SVG</a>
      {onPNG && (
        <button onClick={onPNG} className="text-xs font-medium px-2 py-1 rounded bg-card hover:bg-primary/20 transition-colors">PNG</button>
      )}
    </div>
  )
}

function SVGPreview({ svg, className = '' }: { svg: string; className?: string }) {
  return (
    <div
      className={`flex justify-center items-center bg-background rounded-xl overflow-hidden ${className}`}
      dangerouslySetInnerHTML={{ __html: svg }}
    />
  )
}

// ---------------------------------------------------------------------------
// Page
// ---------------------------------------------------------------------------

export default function MediaKitPage() {
  const locale = useLocale()
  const uiCopy = useUiCopy("publicCopy.mediaKit")

  const pillarCopy = useUiCopy("publicCopy.pillars")
  const subtitle = pillarCopy('yourBiologicalOperatingSystem')
  const horizontal = generateLockupSVG('horizontal', subtitle)
  const vertical = generateLockupSVG('vertical', subtitle)
  const bannerSVG = (width: number, height: number) => generateBannerSVG(width, height, subtitle, uiCopy('pressCopyTagline'))
  const staticAssets = STATIC_ASSETS.map(asset => locale === 'es' && (asset.file.includes('/lockups/') || asset.nameKey === 'assetPillarsOverview')
    ? { ...asset, file: asset.file.replace('.svg', '-es.svg') }
    : asset)
  const overview = generatePillarsOverviewSVG(Object.fromEntries(
    PILLAR_IDS.map(id => [id, pillarCopy(`${id}Name`)])
  ) as Record<PillarId, string>)
  const [copiedId, setCopiedId] = useState<string | null>(null)

  const copyToClipboard = useCallback((text: string, id: string) => {
    navigator.clipboard.writeText(text)
    setCopiedId(id)
    setTimeout(() => setCopiedId(null), 2000)
  }, [])

  const CopyBtn = ({ text, id, mono = true }: { text: string; id: string; mono?: boolean }) => (
    <button
      onClick={() => copyToClipboard(text, id)}
      className="flex items-center justify-between w-full p-2 rounded-lg bg-background hover:bg-background/80 transition-colors"
    >
      <span className={`text-sm ${mono ? 'font-mono' : ''}`}>{text}</span>
      {copiedId === id ? <Check className="h-4 w-4 text-green-500 shrink-0" /> : <Copy className="h-4 w-4 shrink-0" />}
    </button>
  )

  return (
    <main className="min-h-screen pt-24 pb-16">
      <LandingSection>
        <div className="max-w-6xl mx-auto">
          {/* Header */}
          <div className="text-center mb-16">
            <h1 className="text-5xl md:text-6xl font-bold mb-6">
              <span className="bg-gradient-to-r from-primary via-cyan-400 to-green-400 bg-clip-text text-transparent">{uiCopy("mediaKit")}</span>
            </h1>
            <p className="text-xl text-muted-foreground max-w-2xl mx-auto mb-8">{uiCopy("brandAssetsColorsAndUsageGuidelinesForLiberture")}</p>
            <div className="flex flex-col sm:flex-row gap-4 justify-center">
              <Button
                size="lg"
                className="bg-primary hover:bg-primary/90 gap-2"
                onClick={() => {
                  const assets = [
                    { svg: generateLogoSVG(512), name: 'liberture-logo-512.svg' },
                    { svg: generateLogoSVG(512, true), name: 'liberture-logo-bg-512.svg' },
                    { svg: generateWordmarkSVG('white'), name: 'liberture-wordmark-white.svg' },
                    { svg: generateWordmarkSVG('gradient'), name: 'liberture-wordmark-gradient.svg' },
                    { svg: horizontal, name: 'liberture-lockup-horizontal.svg' },
                    { svg: vertical, name: 'liberture-lockup-vertical.svg' },
                    { svg: bannerSVG(1200, 630), name: 'liberture-og-banner.svg' },
                    { svg: bannerSVG(1500, 500), name: 'liberture-twitter-banner.svg' },
                    { svg: bannerSVG(1584, 396), name: 'liberture-linkedin-banner.svg' },
                    { svg: generateIconSVG(512), name: 'liberture-icon-512.svg' },
                    { svg: overview, name: 'liberture-pillars-overview.svg' },
                  ]
                  assets.forEach(({ svg, name }, i) => {
                    setTimeout(() => downloadSVG(svg, name), i * 200)
                  })
                }}
              >
                <Package className="h-5 w-5" />{uiCopy("downloadAllSvg")}</Button>
              <Button
                size="lg"
                variant="outline"
                className="gap-2"
                onClick={() => {
                  const assets = [
                    { svg: generateLogoSVG(512), name: 'liberture-logo-512.png', w: 512, h: 512 },
                    { svg: generateLogoSVG(512, true), name: 'liberture-logo-bg-512.png', w: 512, h: 512 },
                    { svg: generateWordmarkSVG('white'), name: 'liberture-wordmark-white.png', w: 400, h: 80 },
                    { svg: generateWordmarkSVG('gradient'), name: 'liberture-wordmark-gradient.png', w: 400, h: 80 },
                    { svg: horizontal, name: 'liberture-lockup-horizontal.png', w: 460, h: 100 },
                    { svg: vertical, name: 'liberture-lockup-vertical.png', w: 240, h: 220 },
                    { svg: bannerSVG(1200, 630), name: 'liberture-og-banner.png', w: 1200, h: 630 },
                    { svg: bannerSVG(1500, 500), name: 'liberture-twitter-banner.png', w: 1500, h: 500 },
                    { svg: generateIconSVG(512), name: 'liberture-icon-512.png', w: 512, h: 512 },
                    { svg: overview, name: 'liberture-pillars-overview.png', w: 1200, h: 320 },
                  ]
                  assets.forEach(({ svg, name, w, h }, i) => {
                    setTimeout(() => downloadPNG(svg, name, w, h), i * 300)
                  })
                }}
              >
                <Package className="h-5 w-5" />{uiCopy("downloadAllPng")}</Button>
            </div>
          </div>

          {/* ============================================================= */}
          <section className="mb-16">
            <h2 className="mb-3 text-2xl font-semibold">{uiCopy('screenshots')}</h2>
            <p className="mb-6 text-muted-foreground">{uiCopy('demoData')}</p>
            <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
              {(['tracker-week', 'matrix', 'morning', 'ledger', 'learn', 'welcome'] as const).map(key => {
                const src = `/screenshots/${locale}/${key}.webp`
                return <a key={key} download={`liberture-${key}-${locale}.webp`} href={src} className="overflow-hidden rounded-xl border border-border hover:border-primary">
                  <NextImage width={1600} height={1000} sizes="(min-width:1024px) 380px, 100vw" src={src} alt="" />
                  <span className="flex items-center justify-between gap-2 p-4">{uiCopy(`shots.${key}`)}<Download aria-hidden className="size-4" /></span>
                </a>
              })}
            </div>
          </section>
          {/* 1. LOGO                                                       */}
          {/* ============================================================= */}
          <section className="mb-20">
            <SectionTitle icon={Image} title={uiCopy("logo")} />

            <div className="grid grid-cols-1 md:grid-cols-2 gap-8 mb-8">
              {/* Animated Logo */}
              <div className="p-8 rounded-2xl bg-card border border-border/50">
                <h3 className="text-lg font-semibold mb-6">{uiCopy("animatedLogo")}</h3>
                <div className="flex justify-center items-center h-48 bg-background rounded-xl mb-6">
                  <LibertureLogo size={120} animate={true} />
                </div>
                <p className="text-sm text-muted-foreground mb-4">{uiCopy("continuousOrbitAnimation6DotsRepresentingOur6")}</p>
                <p className="text-xs text-muted-foreground mb-4">{uiCopy("theAnimatedVersionIsAReactComponentDownload")}</p>
                <DownloadButton
                  label={uiCopy("downloadStaticLogo")}
                  variant="svg"
                  onClick={() => downloadSVG(generateLogoSVG(512), 'liberture-logo-512.svg')}
                />
              </div>

              {/* Static Logo */}
              <div className="p-8 rounded-2xl bg-card border border-border/50">
                <h3 className="text-lg font-semibold mb-6">{uiCopy("staticLogo")}</h3>
                <div className="flex justify-center items-center h-48 bg-background rounded-xl mb-6">
                  <LibertureLogoStatic size={120} />
                </div>
                <p className="text-sm text-muted-foreground mb-4">{uiCopy("staticVerticalAlignmentUseWhenAnimationIsnT")}</p>
                <div className="flex gap-3">
                  <DownloadButton
                    label="SVG"
                    variant="svg"
                    onClick={() => downloadSVG(generateLogoSVG(512), 'liberture-logo-static.svg')}
                  />
                  <DownloadButton
                    label="PNG"
                    variant="png"
                    onClick={() => downloadPNG(generateLogoSVG(512), 'liberture-logo-static.png', 512, 512)}
                  />
                  <DownloadButton
                    label={uiCopy("withBackground")}
                    variant="png"
                    onClick={() => downloadPNG(generateLogoSVG(512, true), 'liberture-logo-bg.png', 512, 512)}
                  />
                </div>
              </div>
            </div>

            {/* Logo Sizes */}
            <div className="p-8 rounded-2xl bg-card border border-border/50 mb-8">
              <h3 className="text-lg font-semibold mb-6">{uiCopy("logoSizes")}</h3>
              <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-6 text-center">
                {LOGO_SIZES.map(({ size, label, descKey }) => (
                  <HelpTooltip key={size} label={uiCopy("downloadSize", { size: label })}><button
                    onClick={() => downloadPNG(generateLogoSVG(size), `liberture-logo-${size}.png`, size, size)}
                    className="group cursor-pointer"
                  >
                    <div className="flex justify-center items-center h-24 bg-background rounded-xl mb-3 group-hover:ring-2 ring-primary/50 transition-all">
                      <LibertureLogoStatic size={Math.min(size, 64)} />
                    </div>
                    <p className="text-sm font-medium">{label}</p>
                    <p className="text-xs text-muted-foreground">{uiCopy(descKey)}</p>
                    <Download className="h-3 w-3 mx-auto mt-1 text-muted-foreground opacity-0 group-hover:opacity-100 transition-opacity" />
                  </button></HelpTooltip>
                ))}
              </div>
              <p className="text-xs text-muted-foreground mt-4 text-center">{uiCopy("clickAnySizeToDownloadAsPng2X")}</p>
            </div>

            {/* Usage Guidelines */}
            <div className="p-8 rounded-2xl bg-card border border-border/50">
              <h3 className="text-lg font-semibold mb-6">{uiCopy("usageGuidelines")}</h3>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                <div className="space-y-4">
                  {[
                    uiCopy("useTheLogoOnDarkBackgrounds0A0A0AOrDarker"),
                    uiCopy("maintainMinimumSpacingAroundTheLogoEqualToDotHeight"),
                    uiCopy("useTheStaticVersionForPrintMaterials"),
                    uiCopy("useTheVersionWithBackgroundForLightSurfaces"),
                  ].map((text, i) => (
                    <div key={i} className="flex items-start gap-3">
                      <div className="w-2 h-2 rounded-full bg-green-500 mt-2 shrink-0" />
                      <div>
                        <p className="font-medium text-green-500">{uiCopy("do")}</p>
                        <p className="text-sm text-muted-foreground">{text}</p>
                      </div>
                    </div>
                  ))}
                </div>
                <div className="space-y-4">
                  {[
                    uiCopy("changeTheColorsOfIndividualDots"),
                    uiCopy("distortOrSkewTheLogoProportions"),
                    uiCopy("placeOnLightBackgroundsWithoutTheDarkBackgroundVersion"),
                    uiCopy("addDropShadowsOrEffectsBeyondTheBuiltInGlow"),
                  ].map((text, i) => (
                    <div key={i} className="flex items-start gap-3">
                      <div className="w-2 h-2 rounded-full bg-red-500 mt-2 shrink-0" />
                      <div>
                        <p className="font-medium text-red-500">{uiCopy("donT")}</p>
                        <p className="text-sm text-muted-foreground">{text}</p>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </section>

          {/* ============================================================= */}
          {/* 2. WORDMARK & LOCKUPS                                         */}
          {/* ============================================================= */}
          <section className="mb-20">
            <SectionTitle icon={Type} title={uiCopy("wordmarkLockups")} />

            <div className="grid grid-cols-1 md:grid-cols-2 gap-8 mb-8">
              {/* Wordmark White */}
              <div className="p-8 rounded-2xl bg-card border border-border/50">
                <h3 className="text-lg font-semibold mb-6">{uiCopy("wordmarkWhite")}</h3>
                <SVGPreview svg={generateWordmarkSVG('white')} className="h-32 p-4 mb-4" />
                <div className="flex gap-3">
                  <DownloadButton label="SVG" variant="svg" onClick={() => downloadSVG(generateWordmarkSVG('white'), 'liberture-wordmark-white.svg')} />
                  <DownloadButton label="PNG" variant="png" onClick={() => downloadPNG(generateWordmarkSVG('white'), 'liberture-wordmark-white.png', 400, 80)} />
                </div>
              </div>

              {/* Wordmark Gradient */}
              <div className="p-8 rounded-2xl bg-card border border-border/50">
                <h3 className="text-lg font-semibold mb-6">{uiCopy("wordmarkGradient")}</h3>
                <SVGPreview svg={generateWordmarkSVG('gradient')} className="h-32 p-4 mb-4" />
                <div className="flex gap-3">
                  <DownloadButton label="SVG" variant="svg" onClick={() => downloadSVG(generateWordmarkSVG('gradient'), 'liberture-wordmark-gradient.svg')} />
                  <DownloadButton label="PNG" variant="png" onClick={() => downloadPNG(generateWordmarkSVG('gradient'), 'liberture-wordmark-gradient.png', 400, 80)} />
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
              {/* Horizontal Lockup */}
              <div className="p-8 rounded-2xl bg-card border border-border/50">
                <h3 className="text-lg font-semibold mb-6">{uiCopy("lockupHorizontal")}</h3>
                <SVGPreview svg={horizontal} className="h-36 p-4 mb-4" />
                <div className="flex gap-3">
                  <DownloadButton label="SVG" variant="svg" onClick={() => downloadSVG(horizontal, 'liberture-lockup-horizontal.svg')} />
                  <DownloadButton label="PNG" variant="png" onClick={() => downloadPNG(horizontal, 'liberture-lockup-horizontal.png', 460, 100)} />
                </div>
              </div>

              {/* Vertical Lockup */}
              <div className="p-8 rounded-2xl bg-card border border-border/50">
                <h3 className="text-lg font-semibold mb-6">{uiCopy("lockupVertical")}</h3>
                <SVGPreview svg={vertical} className="h-56 p-4 mb-4" />
                <div className="flex gap-3">
                  <DownloadButton label="SVG" variant="svg" onClick={() => downloadSVG(vertical, 'liberture-lockup-vertical.svg')} />
                  <DownloadButton label="PNG" variant="png" onClick={() => downloadPNG(vertical, 'liberture-lockup-vertical.png', 240, 220)} />
                </div>
              </div>
            </div>
          </section>

          {/* ============================================================= */}
          {/* 3. BANNERS                                                    */}
          {/* ============================================================= */}
          <section className="mb-20">
            <SectionTitle icon={Monitor} title={uiCopy("socialBanners")} />
            <p className="text-muted-foreground mb-8 -mt-4">{uiCopy("readyToUseBannersForSocialMediaProfiles")}</p>

            <div className="space-y-8">
              {BANNER_CONFIGS.map((banner) => {
                const svg = bannerSVG(banner.width, banner.height)
                const aspectRatio = `${banner.width} / ${banner.height}`
                return (
                  <div key={banner.id} className="p-8 rounded-2xl bg-card border border-border/50">
                    <div className="flex flex-col md:flex-row md:items-center md:justify-between mb-6 gap-4">
                      <div>
                        <h3 className="text-lg font-semibold">{uiCopy(banner.nameKey)}</h3>
                        <p className="text-sm text-muted-foreground">
                          {banner.width} {uiCopy("x")} {banner.height}px — {uiCopy(banner.descKey)}
                        </p>
                      </div>
                      <div className="flex gap-3 shrink-0">
                        <DownloadButton
                          label="SVG"
                          variant="svg"
                          onClick={() => downloadSVG(svg, `liberture-${banner.id}-banner.svg`)}
                        />
                        <DownloadButton
                          label="PNG"
                          variant="png"
                          onClick={() => downloadPNG(svg, `liberture-${banner.id}-banner.png`, banner.width, banner.height)}
                        />
                      </div>
                    </div>
                    <div
                      className="w-full bg-background rounded-xl overflow-hidden"
                      style={{ aspectRatio }}
                    >
                      <div
                        className="w-full h-full"
                        dangerouslySetInnerHTML={{
                          __html: svg.replace(
                            `width="${banner.width}" height="${banner.height}"`,
                            `width="100%" height="100%" preserveAspectRatio="xMidYMid meet"`
                          ),
                        }}
                      />
                    </div>
                  </div>
                )
              })}
            </div>
          </section>

          {/* ============================================================= */}
          {/* 4. APP ICONS                                                  */}
          {/* ============================================================= */}
          <section className="mb-20">
            <SectionTitle icon={Image} title={uiCopy("appIcons")} />
            <p className="text-muted-foreground mb-8 -mt-4">{uiCopy("roundedSquareIconsWithDarkBackgroundForFavicons")}</p>

            <div className="p-8 rounded-2xl bg-card border border-border/50">
              <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-6 text-center">
                {ICON_SIZES.map(({ size, name }) => (
                  <HelpTooltip key={size} label={uiCopy("downloadSize", { size: `${size}×${size}` })}><button
                    onClick={() => downloadPNG(generateIconSVG(size), `${name}.png`, size, size, size <= 64 ? 1 : 2)}
                    className="group cursor-pointer"
                  >
                    <div className="flex justify-center items-center h-20 bg-background rounded-xl mb-2 group-hover:ring-2 ring-primary/50 transition-all">
                      <SVGPreview svg={generateIconSVG(Math.min(size, 48))} />
                    </div>
                    <p className="text-xs font-medium">{size}px</p>
                    <Download className="h-3 w-3 mx-auto mt-1 text-muted-foreground opacity-0 group-hover:opacity-100 transition-opacity" />
                  </button></HelpTooltip>
                ))}
              </div>
              <p className="text-xs text-muted-foreground mt-4 text-center">{uiCopy("clickAnySizeToDownloadAsPng")}</p>
            </div>
          </section>

          {/* ============================================================= */}
          {/* 5a. PILLARS OVERVIEW                                          */}
          {/* ============================================================= */}
          <section className="mb-20">
            <SectionTitle icon={Layers} title={uiCopy("pillarsOverview")} />
            <p className="text-muted-foreground mb-8 -mt-4">{uiCopy("the6PillarsOfLibertureASingleGraphic")}</p>

            <div className="p-8 rounded-2xl bg-card border border-border/50">
              <div className="w-full rounded-xl overflow-hidden mb-6" style={{ aspectRatio: '1200 / 320' }}>
                <div
                  className="w-full h-full"
                  dangerouslySetInnerHTML={{
                    __html: overview.replace(
                      'width="1200" height="320"',
                      'width="100%" height="100%" preserveAspectRatio="xMidYMid meet"'
                    ),
                  }}
                />
              </div>
              <div className="flex gap-3">
                <DownloadButton
                  label="SVG"
                  variant="svg"
                  onClick={() => downloadSVG(overview, 'liberture-pillars-overview.svg')}
                />
                <DownloadButton
                  label="PNG"
                  variant="png"
                  onClick={() => downloadPNG(overview, 'liberture-pillars-overview.png', 1200, 320)}
                />
              </div>
            </div>
          </section>

          {/* ============================================================= */}
          {/* 5b. PILLAR ICONS                                              */}
          {/* ============================================================= */}
          <section className="mb-20">
            <SectionTitle icon={Layers} title={uiCopy("pillarIcons")} />
            <p className="text-muted-foreground mb-8 -mt-4">{uiCopy("individualIconsForEachOfThe6Pillars")}</p>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
              {PILLAR_ICON_DATA.map((pillar) => (
                <div key={pillar.id} className="p-6 rounded-2xl bg-card border border-border/50">
                  <div
                    className="flex justify-center items-center h-32 rounded-xl mb-4"
                    style={{ backgroundColor: `${pillar.color}10` }}
                  >
                    <div className="w-16 h-16 rounded-full flex items-center justify-center" style={{ backgroundColor: pillar.color }}>
                      <pillar.Icon className="h-8 w-8 text-white" />
                    </div>
                  </div>
                  <div className="flex items-center justify-between mb-3">
                    <h3 className="text-lg font-semibold">{pillarCopy(`${pillar.id}Name`)}</h3>
                    <span className="text-xs font-mono text-muted-foreground">{pillar.color}</span>
                  </div>
                  <div className="flex gap-2">
                    <a
                      href={pillar.file}
                      download
                      className="flex items-center justify-center gap-2 flex-1 p-2 rounded-lg bg-background hover:bg-background/80 transition-colors text-sm"
                    >
                      <Download className="h-4 w-4" />
                      SVG
                    </a>
                    <button
                      onClick={() => downloadStaticSVGAsPNG(pillar.file, `liberture-${pillar.id}.png`, 256, 256)}
                      className="flex items-center justify-center gap-2 flex-1 p-2 rounded-lg bg-background hover:bg-background/80 transition-colors text-sm"
                    >
                      <Download className="h-4 w-4" />
                      PNG
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </section>

          {/* ============================================================= */}
          {/* 6. STATIC FILE DOWNLOADS                                      */}
          {/* ============================================================= */}
          <section className="mb-20">
            <SectionTitle icon={FileJson} title={uiCopy("staticAssetsTokens")} />
            <p className="text-muted-foreground mb-8 -mt-4">{uiCopy("preBuiltSvgFilesAndDesignTokensFor")}</p>

            <div className="p-8 rounded-2xl bg-card border border-border/50">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {staticAssets.map((asset) => (
                  <DownloadLink
                    key={asset.file}
                    href={asset.file}
                    label={uiCopy(asset.nameKey)}
                    dims={asset.dims}
                    onPNG={asset.w > 0 ? () => downloadStaticSVGAsPNG(
                      asset.file,
                      asset.file.replace('.svg', '.png').split('/').pop()!,
                      asset.w,
                      asset.h
                    ) : undefined}
                  />
                ))}
              </div>
            </div>
          </section>

          {/* ============================================================= */}
          {/* 7. PILLAR COLORS                                              */}
          {/* ============================================================= */}
          <section className="mb-20">
            <SectionTitle icon={Palette} title={uiCopy("pillarColors")} />
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
              {pillarColors.map((color) => (
                <div key={color.id} className="p-6 rounded-2xl bg-card border border-border/50">
                  <div
                    className="h-24 rounded-xl mb-4"
                    style={{ backgroundColor: color.hex }}
                  />
                  <h3 className="text-lg font-semibold mb-2">{pillarCopy(`${color.id}Name`)}</h3>
                  <div className="space-y-2">
                    <CopyBtn text={color.hex} id={`${color.id}-hex`} />
                    <CopyBtn text={`rgb(${color.rgb})`} id={`${color.id}-rgb`} />
                  </div>
                </div>
              ))}
            </div>
          </section>

          {/* ============================================================= */}
          {/* 6. BRAND COLORS                                               */}
          {/* ============================================================= */}
          <section className="mb-20">
            <SectionTitle icon={Palette} title={uiCopy("brandColors")} />
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              {BRAND_COLORS.map((color, index) => (
                <div key={index} className="p-6 rounded-2xl bg-card border border-border/50">
                  <div className="flex items-center gap-4 mb-4">
                    <div
                      className="h-16 w-16 rounded-xl border border-border shrink-0"
                      style={{ backgroundColor: color.hex }}
                    />
                    <div className="flex-1 min-w-0">
                      <h3 className="text-lg font-semibold mb-1">{uiCopy(color.nameKey)}</h3>
                      <p className="text-sm text-muted-foreground">{uiCopy(color.useKey)}</p>
                    </div>
                  </div>
                  <div className="space-y-2">
                    <CopyBtn text={color.hex} id={`brand-${index}-hex`} />
                    <CopyBtn text={`rgb(${color.rgb})`} id={`brand-${index}-rgb`} />
                  </div>
                </div>
              ))}
            </div>
          </section>

          {/* ============================================================= */}
          {/* 7. TYPOGRAPHY                                                 */}
          {/* ============================================================= */}
          <section className="mb-20">
            <SectionTitle icon={Type} title={uiCopy("typography")} />
            <div className="p-8 rounded-2xl bg-card border border-border/50">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
                <div className="space-y-6">
                  <div>
                    <p className="text-sm text-muted-foreground mb-2">{uiCopy("primaryFont")}</p>
                    <h3 className="text-4xl font-bold mb-2">Inter</h3>
                    <p className="text-muted-foreground mb-3">{uiCopy("usedForAllUiTextHeadingsAndBody")}</p>
                    <Button variant="outline" size="sm" asChild>
                      <a href="https://fonts.google.com/specimen/Inter" target="_blank" rel="noopener noreferrer" className="gap-2">
                        <Download className="h-3 w-3" />{uiCopy("downloadFromGoogleFonts")}</a>
                    </Button>
                  </div>
                  <div>
                    <p className="text-sm text-muted-foreground mb-2">{uiCopy("weightsUsed")}</p>
                    <div className="space-y-2">
                      <p className="font-normal">{uiCopy("label400regularbodytext")}</p>
                      <p className="font-medium">{uiCopy("label500mediumuielements")}</p>
                      <p className="font-semibold">{uiCopy("label600semiboldsubheadings")}</p>
                      <p className="font-bold">{uiCopy("label700boldheadings")}</p>
                    </div>
                  </div>
                </div>
                <div className="space-y-4">
                  <p className="text-sm text-muted-foreground mb-2">{uiCopy("typeScale")}</p>
                  <p className="text-5xl font-bold">{uiCopy("heading1")}</p>
                  <p className="text-4xl font-bold">{uiCopy("heading2")}</p>
                  <p className="text-3xl font-bold">{uiCopy("heading3")}</p>
                  <p className="text-2xl font-semibold">{uiCopy("heading4")}</p>
                  <p className="text-xl font-semibold">{uiCopy("heading5")}</p>
                  <p className="text-lg font-medium">{uiCopy("heading6")}</p>
                  <p className="text-base">{uiCopy("bodyTextTheQuickBrownFoxJumpsOver")}</p>
                  <p className="text-sm text-muted-foreground">{uiCopy("captionTextSecondaryInformationAndMetadata")}</p>
                </div>
              </div>
            </div>
          </section>

          {/* ============================================================= */}
          {/* 8. BOILERPLATE & TAGLINES                                     */}
          {/* ============================================================= */}
          <section className="mb-20">
            <SectionTitle icon={FileText} title={uiCopy("boilerplateTaglines")} />
            <p className="text-muted-foreground mb-8 -mt-4">{uiCopy("readyToCopyTextForPressReleasesPartner")}</p>

            <div className="space-y-6">
              <div className="p-6 rounded-2xl bg-card border border-border/50">
                <div className="flex items-center justify-between mb-3">
                  <h3 className="text-sm font-semibold uppercase tracking-wider text-muted-foreground">{uiCopy("tagline")}</h3>
                </div>
                <p className="text-xl font-semibold mb-3">{uiCopy("pressCopyTagline")}</p>
                <CopyBtn text={uiCopy("pressCopyTagline")} id="bp-tagline" mono={false} />
              </div>

              <div className="p-6 rounded-2xl bg-card border border-border/50">
                <div className="flex items-center justify-between mb-3">
                  <h3 className="text-sm font-semibold uppercase tracking-wider text-muted-foreground">{uiCopy("oneLiner")}</h3>
                </div>
                <p className="text-base mb-3">{uiCopy("pressCopyOneliner")}</p>
                <CopyBtn text={uiCopy("pressCopyOneliner")} id="bp-oneliner" mono={false} />
              </div>

              <div className="p-6 rounded-2xl bg-card border border-border/50">
                <div className="flex items-center justify-between mb-3">
                  <h3 className="text-sm font-semibold uppercase tracking-wider text-muted-foreground">{uiCopy("pressBoilerplate")}</h3>
                </div>
                <p className="text-base text-muted-foreground mb-3 leading-relaxed">{uiCopy("pressCopyPress")}</p>
                <CopyBtn text={uiCopy("pressCopyPress")} id="bp-press" mono={false} />
              </div>
            </div>
          </section>

          {/* ============================================================= */}
          {/* CTA                                                           */}
          {/* ============================================================= */}
          <section>
            <div className="p-8 rounded-2xl bg-gradient-to-br from-primary/20 to-cyan-400/20 border border-primary/30 text-center">
              <h2 className="text-2xl font-bold mb-4">{uiCopy("needMoreAssets")}</h2>
              <p className="text-muted-foreground mb-6 max-w-2xl mx-auto">{uiCopy("forPressInquiriesPartnershipRequestsOrCustomAssets")}</p>
              <Button asChild className="bg-primary hover:bg-primary/90">
                <a href="/contact">{uiCopy("contactUs")}</a>
              </Button>
            </div>
          </section>
        </div>
      </LandingSection>
    </main>
  )
}
