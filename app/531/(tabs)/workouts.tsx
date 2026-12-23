import * as Haptics from 'expo-haptics';

import { Alert, GestureResponderEvent, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { Maxes, clearCompleted, defaultMaxes, loadCompleted, loadMaxes, saveCompleted } from '@/lib/storage';
import React, { useCallback, useRef, useState } from 'react';
import Reanimated, {
  Extrapolation,
  SharedValue,
  interpolate,
  useAnimatedStyle,
} from 'react-native-reanimated';
import ReanimatedSwipeable, { SwipeableMethods } from 'react-native-gesture-handler/ReanimatedSwipeable';
import { calculateSetWeight, getWeekSets, is531WorkoutDay, workoutDays, workoutId, workoutWeeks } from '@/lib/workout-plan';

import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Colors } from '@/constants/theme';
import { IconSymbol } from '@/components/ui/icon-symbol';
import { ProgramHeader } from '@/components/program-header';
import { SafeAreaContainer } from '@/components/safe-area';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { useRouter } from 'expo-router';
import { useFocusEffect } from 'expo-router/react-navigation';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

export default function WorkoutsScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const [maxes, setMaxes] = useState<Maxes>(defaultMaxes);
  const [completed, setCompleted] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [status, setStatus] = useState('');
  // Ref mirrors completed so updateCompletion always reads the current value
  // without being recreated on every state change (which would re-render all cards).
  // Every mutation site updates both state and ref immediately.
  const completedRef = useRef<string[]>([]);

  useFocusEffect(
    useCallback(() => {
      let active = true;
      const load = async () => {
        const [storedMaxes, storedCompleted] = await Promise.all([loadMaxes(), loadCompleted()]);
        if (active) {
          setMaxes(storedMaxes);
          setCompleted(storedCompleted);
          completedRef.current = storedCompleted;
          setLoading(false);
        }
      };
      load();
      return () => {
        active = false;
      };
    }, []),
  );

  const updateCompletion = useCallback(
    async (id: string, shouldComplete: boolean) => {
      const prev = completedRef.current;
      const next = shouldComplete
        ? Array.from(new Set([...prev, id]))
        : prev.filter((item) => item !== id);
      // Update ref immediately so back-to-back calls don't race.
      completedRef.current = next;
      setCompleted(next);
      await saveCompleted(next);
    },
    [],
  );

  const handleResetCycle = useCallback(() => {
    Alert.alert('Reset cycle?', 'This will clear all workout completions', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Reset',
        style: 'destructive',
        onPress: async () => {
          await clearCompleted();
          completedRef.current = [];
          setCompleted([]);
          setStatus('Cycle reset');
          setTimeout(() => setStatus(''), 1500);
        },
      },
    ]);
  }, []);

  const maxesUnset = maxes.squat === 0 && maxes.bench === 0 && maxes.deadlift === 0;
  if (loading) {
    return (
      <ThemedView style={styles.centered}>
        <ThemedText>Loading workouts…</ThemedText>
      </ThemedView>
    );
  }

  return (
    <SafeAreaContainer edges={['top', 'right', 'left']}>
      <ThemedView style={styles.container}>
        <ScrollView
          contentContainerStyle={[styles.scrollContent, { paddingBottom: insets.bottom + 100 }]}
          showsVerticalScrollIndicator={false}>
          <ProgramHeader title="Workouts" />
          {maxesUnset ? (
            <Card style={styles.emptyCard}>
              <ThemedText type="defaultSemiBold">Set your training maxes first</ThemedText>
              <ThemedText style={styles.emptySubtext}>
                Go to the Maxes tab to enter your training maxes. Weights will appear here once they&apos;re set.
              </ThemedText>
            </Card>
          ) : null}
          {workoutWeeks.map((week) => (
            <View key={week.week} style={styles.weekBlock}>
              <ThemedText type="subtitle" style={styles.weekHeader}>
                Week {week.week}
              </ThemedText>
              <View style={styles.liftsRow}>
                {workoutDays.map((day) => {
                  const dayKey = day.key;
                  const id = workoutId(week.week, dayKey);
                  const isDone = completed.includes(id);
                  const isWeightedPullups = dayKey === 'weighted-pullups';
                  const sets = is531WorkoutDay(dayKey)
                    ? getWeekSets(week.week).map((set) => ({
                        ...set,
                        weight: calculateSetWeight(maxes[dayKey] ?? 0, set.percent),
                      }))
                    : Array.from({ length: 5 }, () => ({ reps: '5' }));
                  const schemeLabel = is531WorkoutDay(dayKey)
                    ? `${week.label}${week.sets.some((set) => set.amrap) ? '+' : ''}`
                    : '5x5';
                  return (
                    <WorkoutCard
                      key={day.key}
                      id={id}
                      liftLabel={day.label}
                      schemeLabel={schemeLabel}
                      sets={sets}
                      isDone={isDone}
                      weekNumber={week.week}
                      pullupWeight={isWeightedPullups ? (maxes.weightedPullupWeight ?? 0) : undefined}
                      onToggleComplete={(shouldComplete) => updateCompletion(id, shouldComplete)}
                      onPress={() => router.push(`/531/workout/${id}`)}
                    />
                  );
                })}
              </View>
            </View>
          ))}

          <Button title="Reset Cycle" variant="secondary" onPress={handleResetCycle} style={styles.resetButton} />
          {status ? <ThemedText style={styles.status}>{status}</ThemedText> : null}
        </ScrollView>
      </ThemedView>
    </SafeAreaContainer>
  );
}

type CardSet = {
  weight?: number;
  reps: string;
  amrap?: boolean;
};

type WorkoutCardProps = {
  id: string;
  liftLabel: string;
  schemeLabel: string;
  sets: CardSet[];
  isDone: boolean;
  weekNumber: number;
  pullupWeight?: number;
  onToggleComplete: (complete: boolean) => void;
  onPress: () => void;
};

function WorkoutCard({
  liftLabel,
  schemeLabel,
  sets,
  isDone,
  weekNumber,
  pullupWeight,
  onToggleComplete,
  onPress,
}: WorkoutCardProps) {
  const swipeRef = useRef<SwipeableMethods | null>(null);

  const handleSwipeOpen = () => {
    Haptics.notificationAsync(
      isDone ? Haptics.NotificationFeedbackType.Warning : Haptics.NotificationFeedbackType.Success,
    );
    onToggleComplete(!isDone);
    swipeRef.current?.close();
  };

  const handleIconPress = (event: GestureResponderEvent) => {
    event.stopPropagation();
    Haptics.notificationAsync(
      isDone ? Haptics.NotificationFeedbackType.Warning : Haptics.NotificationFeedbackType.Success,
    );
    onToggleComplete(!isDone);
  };

  return (
    <View style={styles.cardWrapper}>
      <ReanimatedSwipeable
        ref={swipeRef}
        friction={2}
        leftThreshold={32}
        enableTrackpadTwoFingerGesture
        overshootLeft={false}
        renderLeftActions={(progress, dragX) => (
          <SwipeAction progress={progress} dragX={dragX} isDone={isDone} />
        )}
        onSwipeableOpen={handleSwipeOpen}
        containerStyle={styles.swipeContainer}
        childrenContainerStyle={styles.swipeChild}>
        <Pressable onPress={onPress} accessibilityRole="button">
          {({ pressed }) => (
            <Card
              style={[
                styles.card,
                pressed && styles.cardPressed,
                isDone && {
                  borderColor: Colors.dark.tint,
                  backgroundColor: 'rgba(141, 163, 153, 0.1)',
                },
              ]}>
              <View style={styles.cardHeader}>
                <View>
                  <ThemedText type="label" style={{ color: Colors.dark.tint }}>
                    Week {weekNumber} • {schemeLabel}
                  </ThemedText>
                  <ThemedText
                    type="title"
                    style={
                      isDone ? { textDecorationLine: 'line-through', color: Colors.dark.textMuted } : undefined
                    }>
                    {liftLabel}
                  </ThemedText>
                </View>
                <Pressable
                  onPress={handleIconPress}
                  hitSlop={8}
                  accessibilityRole="button"
                  accessibilityLabel={isDone ? 'Mark as not complete' : 'Mark as complete'}>
                  <IconSymbol
                    name={isDone ? 'checkmark.circle.fill' : 'circle'}
                    size={28}
                    color={isDone ? Colors.dark.tint : Colors.dark.icon}
                  />
                </Pressable>
              </View>

              <View style={[styles.setsColumn, isDone && { opacity: 0.5 }]}>
                {pullupWeight !== undefined ? (
                  <ThemedText style={styles.setLine}>
                    5x5{pullupWeight ? ` @ ${pullupWeight} lbs` : ''}
                  </ThemedText>
                ) : (
                  sets.map((set, idx) => (
                    <ThemedText key={`${set.reps}-${idx}`} style={styles.setLine}>
                      {typeof set.weight === 'number'
                        ? `${set.weight} x ${set.reps}${set.amrap ? ' (AMRAP)' : ''}`
                        : `Set ${idx + 1} • ${set.reps} reps`}
                    </ThemedText>
                  ))
                )}
              </View>
            </Card>
          )}
        </Pressable>
      </ReanimatedSwipeable>
    </View>
  );
}

function SwipeAction({
  progress,
  dragX,
  isDone,
}: {
  progress: SharedValue<number>;
  dragX: SharedValue<number>;
  isDone: boolean;
}) {
  // Use dragX to satisfy lint even if not used visually
  void dragX;
  const animatedStyle = useAnimatedStyle(() => {
    const scale = interpolate(progress.value, [0, 1], [0.5, 1.2], Extrapolation.CLAMP);
    const opacity = interpolate(progress.value, [0, 0.8, 1], [0, 1, 1]);
    return {
      transform: [{ scale }],
      opacity,
    };
  });

  return (
    <Reanimated.View
      style={[
        styles.actionPanel,
        { backgroundColor: isDone ? Colors.dark.surfaceHighlight : Colors.dark.tint },
      ]}>
      <Reanimated.View style={[styles.actionContent, animatedStyle]}>
        <IconSymbol
          name={isDone ? 'arrow.uturn.backward' : 'checkmark.circle.fill'}
          size={32}
          color={isDone ? Colors.dark.text : Colors.dark.background}
        />
        <ThemedText
          type="defaultSemiBold"
          style={{
            color: isDone ? Colors.dark.text : Colors.dark.background,
            marginTop: 4,
          }}>
          {isDone ? 'Not Complete' : 'Complete'}
        </ThemedText>
      </Reanimated.View>
    </Reanimated.View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  scrollContent: {
    gap: 16,
    padding: 16,
    paddingBottom: 100,
  },
  weekBlock: {
    gap: 12,
  },
  weekHeader: {
    opacity: 0.8,
  },
  liftsRow: {
    gap: 12,
  },
  cardWrapper: {
    borderRadius: 16,
  },
  swipeContainer: {
    borderRadius: 16,
  },
  swipeChild: {
    borderRadius: 16,
    overflow: 'hidden',
  },
  actionPanel: {
    justifyContent: 'center',
    width: '100%',
    height: '100%',
    borderRadius: 16,
    paddingLeft: 16,
  },
  actionContent: {
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
  },
  card: {
    gap: 10,
  },
  cardPressed: {
    opacity: 0.9,
  },
  cardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
  },
  setsColumn: {
    marginTop: 10,
    gap: 6,
  },
  setLine: {
    color: Colors.dark.text,
  },
  resetButton: {
    marginTop: 8,
  },
  emptyCard: {
    gap: 8,
    borderColor: Colors.dark.tint,
    borderWidth: 1,
  },
  emptySubtext: {
    color: Colors.dark.textMuted,
    fontSize: 14,
  },
  status: {
    textAlign: 'center',
    color: Colors.dark.textMuted,
  },
  centered: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
