import React, { useState, useRef, useMemo, useEffect, useCallback } from 'react';
import {
  View, Text, StyleSheet, TouchableOpacity, Pressable,
  Animated, SafeAreaView, Platform, StatusBar,
  type LayoutChangeEvent,
} from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { useTheme } from '../../theme/ThemeContext';
import { useResponsive } from '../../theme/responsive';
import HomeScreen, { type HomeTutorialTarget } from '../Home/HomeScreen';
import {
  WheelPreviewScene, DetailPreviewScene, ChildrenPreviewScene, type SceneTarget, type ViewNode,
} from './TutorialScenes';

// ── Guided tour ───────────────────────────────────────────────────────────────
//
// The tutorial renders a real (non-interactive) screen behind a dimmed
// overlay, cuts a spotlight hole around the area being explained, and
// places the tooltip card next to it. Home-screen steps use the actual
// HomeScreen; the entry-flow steps use static previews built from the real
// wheel/slider components (see TutorialScenes.tsx).
//
// Targets are measured live with measureInWindow, so the spotlight follows
// the real layout on any device size or orientation instead of guessing
// at fixed positions.

type TargetId = HomeTutorialTarget | SceneTarget;
type Scene    = 'home' | 'wheel' | 'detail' | 'children';

interface Step {
  title:    string;
  text:     string;
  scene:    Scene;
  /** Area to spotlight. null = no spotlight, card centered. */
  target:   TargetId | null;
  isFinal?: boolean;
}

const STEPS: Step[] = [
  {
    title:  'Your Mood Graph',
    scene:  'home',
    target: 'graph',
    text:   'This graph plots your daily score from your recent entries on a scale of -10 to +10. Green dots are positive days and red dots are harder ones. The dashed gold line shows which way your mood is trending.',
  },
  {
    title:  'History',
    scene:  'home',
    target: 'history',
    text:   'This is the History tab. Here you can view past entries by day, month, or year. History displays important overall stats and trends related to your emotions, intensity, and total scores.',
  },
  {
    title:  'Insight',
    scene:  'home',
    target: 'insight',
    text:   'This is the Insights tab. Here you will find articles and advice based on common entry topics or emotional trends. Trends are based on both frequency and intensity.',
  },
  {
    title:  'New Entry',
    scene:  'home',
    target: 'newEntry',
    text:   'This is the New Entry tab. Tap it to log how you are feeling. Each entry walks you through choosing your emotions, rating their intensity, and writing a short note. Your graph will begin generating once you have made a few entries.',
  },
  {
    title:  'Settings',
    scene:  'home',
    target: 'settings',
    text:   'This is the Settings tab. Set a daily reminder, switch between dark, light, or auto mode, turn on Children\'s Mode, generate a PDF report to share with your therapist, or revisit this tutorial at any time.',
  },
  {
    title:  'Emotion Wheel',
    scene:  'wheel',
    target: 'wheel',
    text:   'The Emotion Wheel lets you scroll through eight core emotions rooted in Plutchik\'s Wheel of Emotions. Tap the center for the core emotion, or the milder and more intense versions on either side. Long-press any of them to see a definition and example. Confirm with ✓, and add as many emotions as you felt.',
  },
  {
    title:  'Intensity Slider',
    scene:  'detail',
    target: 'slider',
    text:   'After choosing an emotion, rate how strongly you felt it on a scale of 1 to 10. A 1 means you barely felt the emotion. A 10 means it was all you could think about.',
  },
  {
    title:  'Journal Note',
    scene:  'detail',
    target: 'journal',
    text:   'Next, write 1–4 sentences about what caused the feeling. Your notes appear in your daily summary and help you spot what is behind your patterns over time.',
  },
  {
    title:  'Children\'s Mode',
    scene:  'children',
    target: 'children',
    text:   'For younger users, turn on Children\'s Mode in Settings. It replaces the wheel with five simple feelings: Happy, Sad, Angry, Nervous, and Bored. Intensity becomes four easy choices instead of 1 to 10, and notes only need a sentence or two. Tap "What is this?" under any feeling for a kid-friendly explanation.',
  },
  {
    title:   'You\'re all set!',
    scene:   'home',
    target:  'newEntry',
    isFinal: true,
    text:    'Whenever you are ready, tap New Entry to log your first emotions and start building your emotional picture.',
  },
];

interface Rect { x: number; y: number; w: number; h: number }

function sameRect(a: Rect | null, b: Rect | null): boolean {
  if (a === b) return true;
  if (!a || !b) return false;
  return Math.abs(a.x - b.x) < 0.5 && Math.abs(a.y - b.y) < 0.5 &&
         Math.abs(a.w - b.w) < 0.5 && Math.abs(a.h - b.h) < 0.5;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}

/** SVG path for a rounded rectangle, used as the spotlight cutout. */
function roundedRectPath({ x, y, w, h }: Rect, r: number): string {
  const rr = Math.min(r, w / 2, h / 2);
  return [
    `M ${x + rr} ${y}`,
    `H ${x + w - rr}`, `A ${rr} ${rr} 0 0 1 ${x + w} ${y + rr}`,
    `V ${y + h - rr}`, `A ${rr} ${rr} 0 0 1 ${x + w - rr} ${y + h}`,
    `H ${x + rr}`,     `A ${rr} ${rr} 0 0 1 ${x} ${y + h - rr}`,
    `V ${y + rr}`,     `A ${rr} ${rr} 0 0 1 ${x + rr} ${y}`,
    'Z',
  ].join(' ');
}

const SPOTLIGHT_PAD   = 6;    // breathing room between target and ring
const CARD_MAX_WIDTH  = 440;
const SIDE_MIN_WIDTH  = 260;  // narrowest card worth placing beside a target
const EST_CARD_HEIGHT = 240;  // used until the card has been measured
// Keep the card clear of the status bar / notch and home indicator. The app
// has no SafeAreaProvider, so these are conservative fixed insets.
const TOP_INSET    = Platform.OS === 'android' ? (StatusBar.currentHeight ?? 24) + 8 : 52;
const BOTTOM_INSET = 24;

interface Props {
  onComplete: () => void;
  onSkip: () => void;
}

export default function OnboardingScreen({ onComplete, onSkip }: Props) {
  const [step, setStep] = useState(0);
  const fadeAnim  = useRef(new Animated.Value(1)).current;
  const pulseAnim = useRef(new Animated.Value(0)).current;
  const animating = useRef(false);

  const { colors, spacing, fontSize, radius } = useTheme();
  const { width, height } = useResponsive();

  const styles = useMemo(
    () => createStyles(colors, spacing, fontSize, radius),
    [colors, spacing, fontSize, radius],
  );

  const current = STEPS[step];
  const isFinal = step === STEPS.length - 1;

  // ── Target registration & measurement ─────────────────────────────────

  const rootRef = useRef<ViewNode>(null);
  const targets = useRef<Partial<Record<TargetId, ViewNode | null>>>({});
  const [hole, setHole] = useState<Rect | null>(null);
  const [cardHeight, setCardHeight] = useState(EST_CARD_HEIGHT);

  const registerTarget = useCallback((id: TargetId, node: ViewNode | null) => {
    targets.current[id] = node;
  }, []);

  const measure = useCallback(() => {
    const id   = STEPS[step].target;
    const root = rootRef.current;
    if (!id) { setHole(null); return; }
    const node = targets.current[id];
    if (!node || !root) return;

    root.measureInWindow((rx, ry) => {
      node.measureInWindow((x, y, w, h) => {
        if (!w || !h) return; // not laid out yet — a later pass will catch it
        const next: Rect = {
          x: x - rx - SPOTLIGHT_PAD,
          y: y - ry - SPOTLIGHT_PAD,
          w: w + SPOTLIGHT_PAD * 2,
          h: h + SPOTLIGHT_PAD * 2,
        };
        setHole(prev => (sameRect(prev, next) ? prev : next));
      });
    });
  }, [step]);

  // Re-measure whenever the step or screen size changes. Several passes
  // because the scene behind may still be settling its own layout (the
  // home graph measures itself, the detail preview scrolls into place).
  useEffect(() => {
    const timers = [50, 250, 600].map(ms => setTimeout(measure, ms));
    return () => timers.forEach(clearTimeout);
  }, [measure, width, height]);

  // ── Spotlight ring pulse ──────────────────────────────────────────────

  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulseAnim, { toValue: 1, duration: 900, useNativeDriver: true }),
        Animated.timing(pulseAnim, { toValue: 0, duration: 900, useNativeDriver: true }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [pulseAnim]);

  // ── Step navigation ───────────────────────────────────────────────────

  function goTo(nextStep: number) {
    if (animating.current) return; // ignore taps mid-transition
    animating.current = true;

    Animated.timing(fadeAnim, {
      toValue: 0,
      duration: 200,
      useNativeDriver: true,
    }).start(() => {
      // Clear the old cutout so the previous target doesn't stay lit
      // while the next one is measured.
      if (STEPS[nextStep].target !== STEPS[step].target ||
          STEPS[nextStep].scene  !== STEPS[step].scene) {
        setHole(null);
      }
      setStep(nextStep);
      Animated.timing(fadeAnim, {
        toValue: 1,
        duration: 250,
        delay: 120, // give the new target a moment to be measured
        useNativeDriver: true,
      }).start(() => { animating.current = false; });
    });
  }

  function advance() {
    if (step < STEPS.length - 1) goTo(step + 1);
    else onComplete();
  }

  function back() {
    if (step > 0) goTo(step - 1);
  }

  // ── Card placement ────────────────────────────────────────────────────
  //
  // Prefer below the target, then above, then beside it (landscape, where
  // targets are tall), and finally centered on top as a last resort.

  const margin    = spacing.lg;
  const gap       = spacing.md;
  const fullWidth = Math.min(width - margin * 2, CARD_MAX_WIDTH);

  let cardStyle: { top: number; left: number; width: number };
  if (!hole) {
    cardStyle = {
      width: fullWidth,
      left:  (width - fullWidth) / 2,
      top:   Math.max(TOP_INSET, (height - cardHeight) / 2),
    };
  } else {
    const spaceBelow = height - BOTTOM_INSET - (hole.y + hole.h) - gap;
    const spaceAbove = hole.y - TOP_INSET - gap;
    const spaceRight = width - (hole.x + hole.w) - gap - margin;
    const spaceLeft  = hole.x - gap - margin;
    const centeredX  = clamp(hole.x + hole.w / 2 - fullWidth / 2, margin, width - fullWidth - margin);
    const centeredY  = clamp(
      hole.y + hole.h / 2 - cardHeight / 2,
      TOP_INSET,
      Math.max(TOP_INSET, height - BOTTOM_INSET - cardHeight),
    );

    if (spaceBelow >= cardHeight) {
      cardStyle = { width: fullWidth, left: centeredX, top: hole.y + hole.h + gap };
    } else if (spaceAbove >= cardHeight) {
      cardStyle = { width: fullWidth, left: centeredX, top: hole.y - gap - cardHeight };
    } else if (Math.max(spaceRight, spaceLeft) >= SIDE_MIN_WIDTH) {
      const onRight = spaceRight >= spaceLeft;
      const w = Math.min(onRight ? spaceRight : spaceLeft, CARD_MAX_WIDTH);
      cardStyle = {
        width: w,
        left:  onRight ? hole.x + hole.w + gap : hole.x - gap - w,
        top:   centeredY,
      };
    } else {
      cardStyle = {
        width: fullWidth,
        left:  (width - fullWidth) / 2,
        top:   Math.max(TOP_INSET, (height - cardHeight) / 2),
      };
    }
  }

  function onCardLayout(e: LayoutChangeEvent) {
    const h = Math.round(e.nativeEvent.layout.height);
    if (Math.abs(h - cardHeight) > 1) setCardHeight(h);
  }

  // ── Render ────────────────────────────────────────────────────────────

  const overlayPath =
    `M 0 0 H ${width} V ${height} H 0 Z` +
    (hole ? ' ' + roundedRectPath(hole, radius.lg + SPOTLIGHT_PAD) : '');

  const ringOpacity = pulseAnim.interpolate({ inputRange: [0, 1], outputRange: [1, 0.35] });

  return (
    <Pressable
      ref={rootRef}
      collapsable={false}
      style={styles.container}
      onPress={isFinal ? undefined : advance}
      onLayout={measure}
      accessibilityRole="button"
      accessibilityHint={isFinal ? undefined : 'Continues to the next tutorial step'}
    >
      {/* Scene behind the overlay — real layout, but not interactive */}
      <View style={StyleSheet.absoluteFill} pointerEvents="none">
        {current.scene === 'home' && (
          <HomeScreen onNavigate={() => {}} registerTutorialTarget={registerTarget} />
        )}
        {current.scene === 'wheel' && (
          <WheelPreviewScene registerTarget={registerTarget} />
        )}
        {current.scene === 'children' && (
          <ChildrenPreviewScene registerTarget={registerTarget} />
        )}
        {current.scene === 'detail' && (
          <DetailPreviewScene
            registerTarget={registerTarget}
            focus={current.target === 'journal' ? 'journal' : 'slider'}
          />
        )}
      </View>

      {/* Dim overlay with the spotlight cut out */}
      <Svg style={StyleSheet.absoluteFill} width={width} height={height} pointerEvents="none">
        <Path d={overlayPath} fill="rgba(0,0,0,0.72)" fillRule="evenodd" />
      </Svg>

      {/* Pulsing ring around the spotlight */}
      {hole && (
        <Animated.View
          pointerEvents="none"
          style={[
            styles.ring,
            {
              left:         hole.x,
              top:          hole.y,
              width:        hole.w,
              height:       hole.h,
              borderRadius: radius.lg + SPOTLIGHT_PAD,
              opacity:      Animated.multiply(fadeAnim, ringOpacity),
            },
          ]}
        />
      )}

      {/* Skip button — hidden on final step */}
      {!isFinal && (
        <SafeAreaView style={styles.skipContainer}>
          <TouchableOpacity style={styles.skipButton} onPress={onSkip}>
            <Text style={styles.skipText}>Skip</Text>
          </TouchableOpacity>
        </SafeAreaView>
      )}

      {/* Tooltip card */}
      <Animated.View
        onLayout={onCardLayout}
        style={[styles.tooltipCard, cardStyle, { opacity: fadeAnim }]}
      >
        <Text style={styles.stepCounter}>{step + 1} of {STEPS.length}</Text>
        <Text style={styles.tooltipTitle}>{current.title}</Text>
        <Text style={styles.tooltipText}>{current.text}</Text>

        {/* Progress dots */}
        <View style={styles.dotsRow}>
          {STEPS.map((_, i) => (
            <View key={i} style={[styles.dot, i === step && styles.dotActive]} />
          ))}
        </View>

        <View style={styles.footerRow}>
          {step > 0 ? (
            <TouchableOpacity onPress={back} hitSlop={12}>
              <Text style={styles.backText}>← Back</Text>
            </TouchableOpacity>
          ) : <View />}

          {isFinal ? (
            <TouchableOpacity style={styles.finalButton} onPress={onComplete}>
              <Text style={styles.finalButtonText}>Begin →</Text>
            </TouchableOpacity>
          ) : (
            <Text style={styles.tapHint}>Tap anywhere to continue</Text>
          )}
        </View>
      </Animated.View>
    </Pressable>
  );
}

// ── Styles ────────────────────────────────────────────────────────────────────
// Card position/width are computed per step from the measured spotlight, so
// only the visual styling lives here.

const createStyles = (colors: any, spacing: any, fontSize: any, radius: any) =>
  StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.background,
  },
  ring: {
    position: 'absolute',
    borderWidth: 2,
    borderColor: colors.purpleLight,
  },
  skipContainer: {
    position: 'absolute',
    top: 0,
    right: 0,
    zIndex: 10,
  },
  skipButton: {
    margin: spacing.lg,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    backgroundColor: 'rgba(255,255,255,0.15)',
    borderRadius: radius.full,
  },
  skipText: {
    color: '#FFFFFF', // always on the dark overlay, regardless of theme
    fontSize: fontSize.sm,
    fontWeight: '600',
  },
  tooltipCard: {
    position: 'absolute',
    backgroundColor: colors.card,
    borderRadius: radius.lg,
    padding: spacing.lg,
    borderWidth: 1,
    borderColor: colors.border,
    shadowColor: colors.purple,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3,
    shadowRadius: 12,
    elevation: 8,
  },
  stepCounter: {
    color: colors.textMuted,
    fontSize: fontSize.xs,
    fontWeight: '600',
    letterSpacing: 1,
    textTransform: 'uppercase',
    marginBottom: spacing.xs,
  },
  tooltipTitle: {
    color: colors.purpleLight,
    fontSize: fontSize.lg,
    fontWeight: '700',
    marginBottom: spacing.sm,
  },
  tooltipText: {
    color: colors.white,
    fontSize: fontSize.md,
    lineHeight: Math.round(fontSize.md * 1.45),
    marginBottom: spacing.md,
  },
  dotsRow: {
    flexDirection: 'row',
    justifyContent: 'center',
    gap: spacing.xs + 2,
    marginBottom: spacing.md,
  },
  dot: {
    width: 8,
    height: 8,
    borderRadius: radius.full,
    backgroundColor: colors.border,
  },
  dotActive: {
    backgroundColor: colors.purple,
    width: 20,
  },
  footerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  backText: {
    color: colors.purpleLight,
    fontSize: fontSize.sm,
    fontWeight: '600',
  },
  tapHint: {
    color: colors.textMuted,
    fontSize: fontSize.xs,
  },
  finalButton: {
    backgroundColor: colors.purple,
    borderRadius: radius.md,
    paddingVertical: spacing.sm + 2,
    paddingHorizontal: spacing.xl,
    alignItems: 'center',
  },
  finalButtonText: {
    color: '#FFFFFF',
    fontSize: fontSize.md,
    fontWeight: '700',
  },
});
