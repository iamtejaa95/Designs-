export type LayerKind = 'background' | 'subject' | 'foreground' | 'text' | 'subtext' | 'accent';

export type AspectRatio = '16:9' | '3:4' | '4:3' | '9:16' | '1:1' | '2:3' | '3:2';

export interface SceneLayer {
  id: string;
  name: string;
  kind: LayerKind;
  src?: string;
  visible: boolean;
  opacity: number;
  blur: number;
  zDepth: number;
  parallaxSpeed: number;
  blendMode?: 'normal' | 'multiply' | 'screen' | 'overlay';
  description?: string;
  objectPositionDesktop?: string;
  objectPositionMobile?: string;
  isLiveText?: boolean;
}

export interface SceneTextCopy {
  eyebrow?: string;
  headlineLine1: string;
  headlineLine2?: string;
  subtext: string;
  ctaLabel?: string;
  cornerNotes?: string[];
  signature?: string;
}

export interface ScenePalette {
  bg: string;
  ink: string;
  accent: string;
  muted: string;
  glassTint: string;
}

export interface SceneDefinition {
  id: string;
  order: number;
  title: string;
  subtitle: string;
  year: string;
  category: string;
  description: string;
  quote: string;
  originalSrc: string;
  aspectRatio: AspectRatio;
  isPrioritySlide: boolean;
  slideIndex?: number;
  palette: ScenePalette;
  headlineFont: string;
  accentFont: string;
  bodyFont: string;
  decomposePrompt: string;
  defaultCopy: SceneTextCopy;
  layers: SceneLayer[];
  generatedAt?: string;
}

export type AppView = 'slides' | 'gallery' | 'studio' | 'export';

export type ViewportMode = 'desktop' | 'mobile';
