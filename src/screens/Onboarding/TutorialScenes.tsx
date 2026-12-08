// ─────────────────────────────────────────────────────────────────────────────
// MoodMap — Tutorial preview scenes
//
// Static, non-interactive stand-ins for screens the tutorial needs to point
// at but can't sensibly mount for real (the live wheel owns a FlatList,
// back-button handling, and selection state; the detail screen needs a
// chosen emotion and would save data). Each scene reuses the real building
// blocks (WheelItem, IntensitySlider) so what the user sees in the tutorial
// matches what they'll see in the app, and registers the areas the tutorial
// spotlights via `registerTarget`.
// ─────────────────────────────────────────────────────────────────────────────

import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  View, Text, StyleSheet, SafeAreaView, ScrollView,
  type LayoutChangeEvent,
} from 'react-native';
import { useTheme } from '../../theme/ThemeContext';
import { useResponsive, moderateScale } from '../../theme/responsive';
import { CORE_EMOTIONS } from '../../core/emotionRegistry';
import type { CoreEmotion } from '../../core/types';
import WheelItem, { EMOTION_COLORS } from '../EmotionWheel/WheelItem';
import { IntensitySlider } from '../EmotionDetail/EmotionDetailScreen';
import { CHILDREN_EMOTIONS, CHILDREN_INTENSITY_LEVELS } from '../../core/childrenMode';

export type SceneTarget = 'wheel' | 'slider' | 'journal' | 'children';
export type ViewNode = React.ComponentRef<typeof View>;

interface SceneProps {
  registerTarget: (id: SceneTarget, node: ViewNode | null) => void;
}

const noop = () => {};

// ── Emotion wheel preview ────────────────────────────────────────────────────

const BASE_EMOTIONS     = CORE_EMOTIONS as unknown as CoreEmotion[];
const PREVIEW_CENTER    = BASE_EMOTIONS.indexOf('Joy' as CoreEmotion);
const TARGET_ITEM_HEIGHT = 110; // matches EmotionWheelScreen

export function WheelPreviewScene({ registerTarget }: SceneProps) {
  const { colors, spacing, fontSize, radius } = useTheme();
  const { scaleFactor } = useResponsive();
  const styles = useMemo(
    () => createWheelStyles(colors, spacing, fontSize, radius),
    [colors, spacing, fontSize, radius],
  );

  const [wrapper, setWrapper] = useState({ width: 0, height: 0 });
  function onWrapperLayout(e: LayoutChangeEvent) {
    const { width, height } = e.nativeEvent.layout;
    setWrapper({ width, height });
  }

  // Same geometry rules as the real wheel: three rows, each capped at the
  // target height but shrunk if the available space is shorter.
  const targetItemHeight = Math.round(moderateScale(TARGET_ITEM_HEIGHT, scaleFactor, 0.4));
  const itemHeight = wrapper.height > 0
    ? Math.max(1, Math.min(targetItemHeight, Math.floor(wrapper.height / 3)))
    : targetItemHeight;

  // Same chip-width math as EmotionWheelScreen so labels size identically.
  const { sideChipInnerWidth, coreChipInnerWidth } = useMemo(() => {
    if (wrapper.width === 0) return { sideChipInnerWidth: 0, coreChipInnerWidth: 0 };
    const innerRowWidth = wrapper.width - spacing.sm * 2 - spacing.lg * 2;
    const units = 1 + 1.3 + 1;
    return {
      sideChipInnerWidth: Math.max(0, innerRowWidth * (1   / units) - 6),
      coreChipInnerWidth: Math.max(0, innerRowWidth * (1.3 / units) - 6),
    };
  }, [wrapper.width, spacing.sm, spacing.lg]);

  const n = BASE_EMOTIONS.length;
  const rows = [-1, 0, 1].map(offset => BASE_EMOTIONS[(PREVIEW_CENTER + offset + n) % n]);
  const centerEmotion = rows[1];

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.header}>
        <Text style={styles.closeText}>✕</Text>
        <Text style={styles.headerTitle}>How did you feel?</Text>
        <View style={{ width: 24 }} />
      </View>

      <Text style={styles.instruction}>
        Scroll to an emotion  •  Tap mild, core, or intense
      </Text>
      <View style={[styles.accentBar, { backgroundColor: EMOTION_COLORS[centerEmotion] }]} />

      <View style={styles.wheelWrapper} onLayout={onWrapperLayout}>
        <View
          collapsable={false}
          ref={node => registerTarget('wheel', node)}
          style={{ height: itemHeight * 3 }}
        >
          <View style={[styles.centerBand, { top: itemHeight, height: itemHeight }]} />
          {rows.map((emotion, i) => (
            <WheelItem
              key={emotion}
              emotion={emotion}
              isSelected={false}
              distanceFromCenter={Math.abs(i - 1)}
              onSelect={noop}
              onInfo={noop}
              itemHeight={itemHeight}
              sideChipInnerWidth={sideChipInnerWidth}
              coreChipInnerWidth={coreChipInnerWidth}
            />
          ))}
        </View>
      </View>

      <Text style={styles.placeholder}>Select an emotion above to continue</Text>
    </SafeAreaView>
  );
}

const createWheelStyles = (colors: any, spacing: any, fontSize: any, radius: any) =>
  StyleSheet.create({
    container: {
      flex:            1,
      backgroundColor: colors.background,
    },
    header: {
      flexDirection:     'row',
      alignItems:        'center',
      justifyContent:    'space-between',
      paddingHorizontal: spacing.lg,
      paddingVertical:   spacing.md,
    },
    closeText: {
      color:    colors.textMuted,
      fontSize: fontSize.lg,
      width:    24,
    },
    headerTitle: {
      color:      colors.white,
      fontSize:   fontSize.lg,
      fontWeight: '700',
    },
    instruction: {
      color:     colors.textMuted,
      fontSize:  fontSize.sm,
      textAlign: 'center',
    },
    accentBar: {
      height:           3,
      marginHorizontal: spacing.xl,
      marginTop:        spacing.sm,
      borderRadius:     radius.full,
    },
    wheelWrapper: {
      flex:           1,
      justifyContent: 'center',
    },
    centerBand: {
      position:          'absolute',
      left:              0,
      right:             0,
      borderTopWidth:    1,
      borderBottomWidth: 1,
      borderColor:       colors.border,
    },
    placeholder: {
      color:         colors.textMuted,
      fontSize:      fontSize.sm,
      textAlign:     'center',
      paddingBottom: spacing.xl,
    },
  });

// ── Emotion detail preview (intensity + journal) ─────────────────────────────

// Cycles the slider so the step visibly demonstrates the 1–10 scale.
const SLIDER_DEMO_VALUES = [3, 5, 7, 9, 7, 5];
const PREVIEW_EMOTION: CoreEmotion = 'Joy' as CoreEmotion;
const SAMPLE_NOTE =
  'My sister called to say she is coming to visit next month. ' +
  'We have not seen each other in almost a year.';

interface DetailSceneProps extends SceneProps {
  /** Which section to scroll into view (small screens can't fit both). */
  focus: 'slider' | 'journal';
}

export function DetailPreviewScene({ registerTarget, focus }: DetailSceneProps) {
  const { colors, spacing, fontSize, radius } = useTheme();
  const styles = useMemo(
    () => createDetailStyles(colors, spacing, fontSize, radius),
    [colors, spacing, fontSize, radius],
  );

  const color = EMOTION_COLORS[PREVIEW_EMOTION];

  const [demoIndex, setDemoIndex] = useState(0);
  useEffect(() => {
    const timer = setInterval(() => setDemoIndex(i => (i + 1) % SLIDER_DEMO_VALUES.length), 700);
    return () => clearInterval(timer);
  }, []);
  const intensity = SLIDER_DEMO_VALUES[demoIndex];

  // Scroll the focused section into view. Section offsets come from
  // onLayout (they're direct children of the scroll content).
  const scrollRef = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const [sectionY, setSectionY] = useState<{ slider?: number; journal?: number }>({});
  useEffect(() => {
    const y = sectionY[focus];
    if (y === undefined) return;
    scrollRef.current?.scrollTo({ y: Math.max(0, y - spacing.md), animated: false });
  }, [focus, sectionY, spacing.md]);

  return (
    <SafeAreaView style={styles.container}>
      <ScrollView
        ref={scrollRef}
        contentContainerStyle={styles.scroll}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.header}>
          <Text style={styles.backText}>← Back</Text>
          <Text style={styles.headerSub}>Emotion 1</Text>
        </View>

        <View style={[styles.emotionCard, { borderColor: color }]}>
          <View style={[styles.emotionBadge, { backgroundColor: color }]}>
            <Text style={styles.emotionBadgeText}>{PREVIEW_EMOTION}</Text>
          </View>
          <Text style={styles.emotionSub}>core · {PREVIEW_EMOTION}</Text>
        </View>

        <View
          style={styles.section}
          collapsable={false}
          ref={node => registerTarget('slider', node)}
          onLayout={e => {
            const y = e.nativeEvent.layout.y;
            setSectionY(prev => (prev.slider === y ? prev : { ...prev, slider: y }));
          }}
        >
          <Text style={styles.sectionTitle}>How intensely did you feel this?</Text>
          <View style={styles.intensityDisplay}>
            <Text style={[styles.intensityNumber, { color }]}>{intensity}</Text>
            <Text style={styles.intensityMax}>/10</Text>
          </View>
          <IntensitySlider value={intensity} onChange={noop} color={color} />
        </View>

        <View
          style={styles.section}
          collapsable={false}
          ref={node => registerTarget('journal', node)}
          onLayout={e => {
            const y = e.nativeEvent.layout.y;
            setSectionY(prev => (prev.journal === y ? prev : { ...prev, journal: y }));
          }}
        >
          <Text style={styles.sectionTitle}>What caused you to feel this way?</Text>
          <Text style={styles.sectionSub}>Write 1–4 sentences. Be as specific as you can.</Text>
          <View style={styles.journalInput}>
            <Text style={styles.journalText}>{SAMPLE_NOTE}</Text>
          </View>
          <View style={styles.noteFooter}>
            <Text style={styles.footerText}>2 / 4 sentences</Text>
            <Text style={styles.footerText}>{SAMPLE_NOTE.length} / 500</Text>
          </View>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const createDetailStyles = (colors: any, spacing: any, fontSize: any, radius: any) =>
  StyleSheet.create({
    container: {
      flex:            1,
      backgroundColor: colors.background,
    },
    scroll: {
      padding:       spacing.lg,
      gap:           spacing.xl,
      paddingBottom: spacing.xxl * 2,
    },
    header: {
      flexDirection:  'row',
      justifyContent: 'space-between',
      alignItems:     'center',
    },
    backText: {
      color:      colors.purpleLight,
      fontSize:   fontSize.md,
      fontWeight: '600',
    },
    headerSub: {
      color:    colors.textMuted,
      fontSize: fontSize.sm,
    },
    emotionCard: {
      backgroundColor: colors.card,
      borderRadius:    radius.lg,
      padding:         spacing.lg,
      alignItems:      'center',
      borderWidth:     2,
      gap:             spacing.sm,
    },
    emotionBadge: {
      paddingHorizontal: spacing.xl,
      paddingVertical:   spacing.md,
      borderRadius:      radius.md,
    },
    emotionBadgeText: {
      color:      colors.textDark,
      fontSize:   fontSize.xl,
      fontWeight: '800',
    },
    emotionSub: {
      color:         colors.textMuted,
      fontSize:      fontSize.sm,
      textTransform: 'uppercase',
      letterSpacing: 1,
    },
    section: {
      gap: spacing.md,
    },
    sectionTitle: {
      color:      colors.white,
      fontSize:   fontSize.md,
      fontWeight: '700',
      lineHeight: 24,
    },
    sectionSub: {
      color:     colors.textMuted,
      fontSize:  fontSize.sm,
      marginTop: -spacing.sm,
    },
    intensityDisplay: {
      flexDirection:  'row',
      alignItems:     'baseline',
      justifyContent: 'center',
      gap:            4,
    },
    intensityNumber: {
      fontSize:   fontSize.hero,
      fontWeight: '800',
      lineHeight: fontSize.hero * 1.1,
    },
    intensityMax: {
      color:    colors.textMuted,
      fontSize: fontSize.xl,
    },
    journalInput: {
      backgroundColor: colors.card,
      borderRadius:    radius.md,
      borderWidth:     1.5,
      borderColor:     colors.border,
      padding:         spacing.md,
      minHeight:       110,
    },
    journalText: {
      color:      colors.white,
      fontSize:   fontSize.md,
      lineHeight: 22,
    },
    noteFooter: {
      flexDirection:  'row',
      justifyContent: 'space-between',
      marginTop:      -spacing.sm,
    },
    footerText: {
      color:    colors.textMuted,
      fontSize: fontSize.xs,
    },
  });

// ── Children's Mode preview ──────────────────────────────────────────────────
//
// A compact version of ChildrenWheelScreen's select step, plus the four
// word-based intensity levels that replace the 1–10 slider, so both fit in
// one spotlight on a phone. Cards are smaller than the real screen's on
// purpose — the real grid is ~3 tall rows and would leave no room for the
// tooltip.

export function ChildrenPreviewScene({ registerTarget }: SceneProps) {
  const { colors, spacing, fontSize, radius } = useTheme();
  const styles = useMemo(
    () => createChildrenStyles(colors, spacing, fontSize, radius),
    [colors, spacing, fontSize, radius],
  );

  const highlightLevel = CHILDREN_INTENSITY_LEVELS[1];
  const levelColor     = CHILDREN_EMOTIONS[0].color;

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.inner}>
        <View style={styles.header}>
          <Text style={styles.backText}>← Back</Text>
          <Text style={styles.headerTitle}>How are you feeling?</Text>
          <View style={{ width: 60 }} />
        </View>

        <View
          collapsable={false}
          ref={node => registerTarget('children', node)}
          style={styles.target}
        >
          <View style={styles.emotionGrid}>
            {CHILDREN_EMOTIONS.map(emotion => (
              <View key={emotion.id} style={styles.emotionWrapper}>
                <View style={[styles.emotionCard, { borderColor: emotion.color }]}>
                  <Text style={styles.emotionEmoji}>{emotion.emoji}</Text>
                  <Text style={[styles.emotionLabel, { color: emotion.color }]} numberOfLines={1}>
                    {emotion.label}
                  </Text>
                </View>
                <Text style={styles.infoText}>What is this?</Text>
              </View>
            ))}
          </View>

          <View style={styles.levels}>
            {CHILDREN_INTENSITY_LEVELS.map(level => {
              const active = level.value === highlightLevel.value;
              return (
                <View
                  key={level.value}
                  style={[
                    styles.levelChip,
                    active && { borderColor: levelColor, backgroundColor: levelColor + '22' },
                  ]}
                >
                  <Text style={styles.levelEmoji}>{level.emoji}</Text>
                  <Text
                    style={[styles.levelLabel, active && { color: levelColor }]}
                    numberOfLines={2}
                  >
                    {level.label}
                  </Text>
                </View>
              );
            })}
          </View>
        </View>
      </View>
    </SafeAreaView>
  );
}

const createChildrenStyles = (colors: any, spacing: any, fontSize: any, radius: any) =>
  StyleSheet.create({
    container: {
      flex:            1,
      backgroundColor: colors.background,
    },
    inner: {
      padding: spacing.lg,
      gap:     spacing.lg,
    },
    header: {
      flexDirection:  'row',
      alignItems:     'center',
      justifyContent: 'space-between',
    },
    backText: {
      color:      colors.purpleLight,
      fontSize:   fontSize.sm,
      fontWeight: '600',
      width:      60,
    },
    headerTitle: {
      color:      colors.white,
      fontSize:   fontSize.lg,
      fontWeight: '700',
      textAlign:  'center',
      flex:       1,
    },
    target: {
      gap: spacing.md,
    },
    emotionGrid: {
      flexDirection:  'row',
      flexWrap:       'wrap',
      justifyContent: 'center',
      gap:            spacing.sm,
    },
    emotionWrapper: {
      width:      '30%',
      alignItems: 'center',
      gap:        2,
    },
    emotionCard: {
      width:           '100%',
      backgroundColor: colors.card,
      borderRadius:    radius.md,
      paddingVertical: spacing.sm,
      alignItems:      'center',
      borderWidth:     2,
    },
    emotionEmoji: {
      fontSize: 28,
    },
    emotionLabel: {
      fontSize:   fontSize.sm,
      fontWeight: '800',
    },
    infoText: {
      color:      colors.textMuted,
      fontSize:   fontSize.xs - 1,
      fontWeight: '600',
    },
    levels: {
      flexDirection: 'row',
      gap:           spacing.xs,
    },
    levelChip: {
      flex:            1,
      backgroundColor: colors.card,
      borderRadius:    radius.sm,
      borderWidth:     2,
      borderColor:     colors.border,
      paddingVertical: spacing.xs,
      paddingHorizontal: 2,
      alignItems:      'center',
    },
    levelEmoji: {
      fontSize: 18,
    },
    levelLabel: {
      color:      colors.white,
      fontSize:   fontSize.xs,
      fontWeight: '700',
      textAlign:  'center',
    },
  });
