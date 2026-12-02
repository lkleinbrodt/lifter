import * as Haptics from 'expo-haptics';

import { Pressable, StyleSheet, View } from 'react-native';
import Animated, { useAnimatedStyle, useReducedMotion, useSharedValue, withRepeat, withSequence, withTiming } from 'react-native-reanimated';
import React, { useEffect, useRef, useState } from 'react';
import { adjustRest, restClock, skipRest, useSession } from '@/lib/session-store';

import { C, numStyle } from '@/constants/theme';
import { ThemedText } from '@/components/themed-text';
import { formatDuration } from '@/lib/workout-edit';
import type { NextUp } from './next-up';
import { PlateDiagram } from './plate-diagram';

/** Re-renders every `ms` while `active`. */
export function useNow(active: boolean, ms = 1000) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!active) return;
    setNow(Date.now());
    const timer = setInterval(() => setNow(Date.now()), ms);
    return () => clearInterval(timer);
  }, [active, ms]);
  return now;
}


/**
 * Bottom bar on the workout screen while a rest timer runs: a fill that drains, the countdown, and
 * what's next. For a superset stopwatch it shows the running time instead (no ±15), and the fill
 * drains to the round target.
 */
export function RestBar({ bottomInset, next }: { bottomInset: number; next?: NextUp }) {
  const { rest } = useSession();
  const now = useNow(!!rest, 250);
  const clock = restClock(rest, now);
  const over = !!clock?.over;
  const fired = useRef<number | null>(null);
  const reduceMotion = useReducedMotion();
  const pulse = useSharedValue(0);

  // Visual nudge when the countdown reaches zero (or the stopwatch its target): the fill pulses twice. The sound and haptic
  // come from the rest notification (lib/session-store.ts), on any screen. The store clears the timer shortly after.
  useEffect(() => {
    if (!rest || !over || fired.current === rest.endsAt) return;
    fired.current = rest.endsAt;
    if (!reduceMotion) pulse.value = withRepeat(withSequence(withTiming(1, { duration: 180 }), withTiming(0, { duration: 240 })), 2);
  }, [over, rest, pulse, reduceMotion]);

  const pulseStyle = useAnimatedStyle(() => ({ opacity: pulse.value * 0.35 }));

  if (!rest || !clock) return null;
  const progress = clock.fraction;
  const caption = clock.stopwatch ? (clock.over ? 'Superset · next round' : 'Superset rest') : clock.over ? 'Rest over' : 'Rest';

  return (
    <View style={styles.shadow}>
    <View style={[styles.bar, { paddingBottom: bottomInset + 8 }]}>
      <View style={[styles.fill, { width: `${progress * 100}%` }]} />
      <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.pulse, pulseStyle]} />
      <View style={styles.row}>
        <View style={styles.timeBlock}>
          <ThemedText type="caption" style={clock.stopwatch && clock.over && styles.goCaption}>
            {caption}
          </ThemedText>
          <ThemedText num style={[styles.time, clock.stopwatch && clock.over && styles.goTime]}>
            {formatDuration(clock.seconds)}
          </ThemedText>
        </View>
        {clock.stopwatch ? null : (
          <>
            <BarButton label="−15" onPress={() => adjustRest(-15)} />
            <BarButton label="+15" onPress={() => adjustRest(15)} />
          </>
        )}
        <BarButton label={clock.stopwatch ? 'Stop' : 'Skip'} primary onPress={() => void skipRest()} />
      </View>
      {next ? (
        <View style={styles.next}>
          <ThemedText type="caption" style={styles.nextCaption}>
            Next
          </ThemedText>
          <ThemedText style={styles.nextName} numberOfLines={1}>
            {next.name} <ThemedText style={styles.nextSet}>· {next.set}</ThemedText>
          </ThemedText>
          <View style={styles.nextRight}>
            <ThemedText num style={styles.nextNumbers} numberOfLines={1}>
              {next.numbers}
            </ThemedText>
          </View>
        </View>
      ) : null}
      {next?.plateWeight ? (
        <View style={styles.nextPlates}>
          <PlateDiagram weight={next.plateWeight} compact />
        </View>
      ) : null}
    </View>
    </View>
  );
}

function BarButton({ label, primary, onPress }: { label: string; primary?: boolean; onPress: () => void }) {
  return (
    <Pressable
      onPress={() => {
        void Haptics.selectionAsync();
        onPress();
      }}
      style={({ pressed }) => [styles.button, primary && styles.primary, pressed && styles.pressed]}
      accessibilityRole="button"
      accessibilityLabel={label === 'Skip' ? 'Skip rest' : label === 'Stop' ? 'Stop the stopwatch' : `${label} seconds`}>
      <ThemedText num={!primary} style={[styles.buttonText, primary && styles.primaryText]}>
        {label}
      </ThemedText>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  // Rounded top with a light rim and an upward shadow, so the bar reads as a sheet over the list.
  shadow: {
    shadowColor: '#000',
    shadowOffset: { width: 0, height: -6 },
    shadowOpacity: 0.4,
    shadowRadius: 14,
    elevation: 12,
  },
  bar: {
    backgroundColor: C.s2,
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
    borderTopWidth: 1,
    borderLeftWidth: 1,
    borderRightWidth: 1,
    borderColor: 'rgba(255,255,255,0.10)',
    paddingHorizontal: 16,
    paddingTop: 12,
    gap: 10,
    overflow: 'hidden',
  },
  fill: {
    position: 'absolute',
    left: 0,
    top: 0,
    bottom: 0,
    backgroundColor: 'rgba(157,193,173,0.15)',
  },
  pulse: { backgroundColor: C.accent },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  timeBlock: { flex: 1 },
  time: { ...numStyle, fontSize: 36, lineHeight: 40, fontWeight: '700', color: C.t1 },
  goTime: { color: C.accent },
  goCaption: { color: C.accent },
  button: {
    height: 48,
    minWidth: 58,
    paddingHorizontal: 12,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: C.s3,
  },
  primary: { backgroundColor: C.accent, minWidth: 72 },
  pressed: { opacity: 0.85, transform: [{ scale: 0.98 }] },
  buttonText: { fontSize: 16, fontWeight: '600', color: C.t1 },
  primaryText: { color: C.onAccent, fontWeight: '700' },
  next: { flexDirection: 'row', alignItems: 'baseline', gap: 8 },
  nextCaption: { color: C.t3 },
  nextName: { flexShrink: 1, fontSize: 15, fontWeight: '600', color: C.t1 },
  nextSet: { fontSize: 15, fontWeight: '400', color: C.t2 },
  nextRight: { marginLeft: 'auto' },
  nextNumbers: { ...numStyle, fontSize: 15, color: C.t2 },
  nextPlates: { alignItems: 'flex-end', marginTop: -6 },
});
