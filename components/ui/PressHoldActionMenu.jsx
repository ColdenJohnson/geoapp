import { useCallback, useEffect, useMemo, useRef } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import MaterialIcons from '@expo/vector-icons/MaterialIcons';

import { usePalette } from '@/hooks/usePalette';
import { radii, shadows } from '@/theme/tokens';
import { textStyles, type } from '@/theme/typography';

export const PRESS_HOLD_ACTION_MENU_DEFAULT_SIZE = {
  width: 236,
  height: 254,
};

export function getPressHoldActionMenuPosition({
  anchorX,
  anchorY,
  menuSize = PRESS_HOLD_ACTION_MENU_DEFAULT_SIZE,
  windowWidth,
  windowHeight,
  topInset = 0,
  bottomInset = 0,
  margin = 20,
}) {
  const width = Math.max(1, menuSize?.width || PRESS_HOLD_ACTION_MENU_DEFAULT_SIZE.width);
  const height = Math.max(1, menuSize?.height || PRESS_HOLD_ACTION_MENU_DEFAULT_SIZE.height);
  const minTop = topInset + margin;
  const maxLeft = Math.max(margin, windowWidth - width - margin);
  const maxTop = Math.max(minTop, windowHeight - bottomInset - height - margin);

  return {
    left: Math.min(maxLeft, Math.max(margin, anchorX - width / 2)),
    top: Math.min(maxTop, Math.max(minTop, anchorY - height + 26)),
  };
}

export function getPressHoldActionMenuOptionAtPoint({
  optionLayouts,
  pointX,
  pointY,
}) {
  if (!optionLayouts || !Number.isFinite(pointX) || !Number.isFinite(pointY)) {
    return null;
  }

  for (const [optionId, layout] of Object.entries(optionLayouts)) {
    if (!layout) continue;
    const left = layout.x;
    const right = left + layout.width;
    const top = layout.y;
    const bottom = top + layout.height;

    if (pointX >= left && pointX <= right && pointY >= top && pointY <= bottom) {
      return optionId;
    }
  }

  return null;
}

export function PressHoldActionMenu({
  activeOptionId = null,
  menuSize = PRESS_HOLD_ACTION_MENU_DEFAULT_SIZE,
  onMenuLayout,
  onOptionLayout,
  onOptionPress,
  onRequestClose,
  position,
  sections = [],
  subtitle = null,
  title = '',
  titleLabel = 'Options',
  visible = false,
}) {
  const colors = usePalette();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const layoutVersion = useMemo(
    () => `${Math.round(position?.left || 0)}:${Math.round(position?.top || 0)}:${Math.round(menuSize?.width || 0)}:${Math.round(menuSize?.height || 0)}`,
    [menuSize?.height, menuSize?.width, position?.left, position?.top]
  );

  if (!visible || !position) {
    return null;
  }

  return (
    <View style={styles.modalRoot} pointerEvents="box-none">
      <Pressable style={styles.backdrop} onPress={onRequestClose} />
      <View pointerEvents="box-none" style={styles.overlayLayer}>
        <View
          style={[
            styles.menu,
            {
              left: position.left,
              top: position.top,
              width: menuSize?.width || PRESS_HOLD_ACTION_MENU_DEFAULT_SIZE.width,
            },
          ]}
          onLayout={(event) => {
            onMenuLayout?.(event.nativeEvent.layout);
          }}
        >
          <View style={styles.header}>
            <Text style={styles.titleLabel}>{titleLabel}</Text>
            <Text style={styles.title} numberOfLines={2}>
              {title}
            </Text>
            {subtitle ? (
              <Text style={styles.subtitle} numberOfLines={1}>
                {subtitle}
              </Text>
            ) : null}
          </View>

          {sections.map((section, sectionIndex) => {
            const isRow = section?.layout === 'row';
            const options = Array.isArray(section?.options) ? section.options : [];

            return (
              <View
                key={section?.id || `${sectionIndex}`}
                style={[
                  styles.section,
                  sectionIndex > 0 ? styles.sectionDivider : null,
                ]}
              >
                {isRow ? (
                  <View style={styles.quickRow}>
                    {options.map((option) => {
                      return (
                        <MenuOptionButton
                          key={option.id}
                          isActive={activeOptionId === option.id}
                          option={option}
                          onOptionLayout={onOptionLayout}
                          onOptionPress={onOptionPress}
                          styles={styles}
                          layoutVersion={layoutVersion}
                          variant="quick"
                        >
                          <View
                            style={[
                              styles.quickIconShell,
                              option?.iconBackgroundColor
                                ? { backgroundColor: option.iconBackgroundColor }
                                : null,
                            ]}
                          >
                            <MaterialIcons
                              name={option.iconName}
                              size={18}
                              color={option.iconColor || colors.text}
                            />
                          </View>
                          <Text
                            style={[
                              styles.quickLabel,
                              option?.textColor ? { color: option.textColor } : null,
                            ]}
                          >
                            {option.label}
                          </Text>
                        </MenuOptionButton>
                      );
                    })}
                  </View>
                ) : (
                  options.map((option) => {
                    return (
                      <MenuOptionButton
                        key={option.id}
                        isActive={activeOptionId === option.id}
                        option={option}
                        onOptionLayout={onOptionLayout}
                        onOptionPress={onOptionPress}
                        styles={styles}
                        layoutVersion={layoutVersion}
                        variant="list"
                      >
                        <View
                          style={[
                            styles.listIconShell,
                            option?.iconBackgroundColor
                              ? { backgroundColor: option.iconBackgroundColor }
                              : null,
                          ]}
                        >
                          <MaterialIcons
                            name={option.iconName}
                            size={18}
                            color={option.iconColor || colors.text}
                          />
                        </View>
                        <Text
                          style={[
                            styles.listLabel,
                            option?.textColor ? { color: option.textColor } : null,
                          ]}
                        >
                          {option.label}
                        </Text>
                      </MenuOptionButton>
                    );
                  })
                )}
              </View>
            );
          })}
        </View>
      </View>
    </View>
  );
}

function MenuOptionButton({
  children,
  isActive,
  onOptionLayout,
  onOptionPress,
  option,
  styles,
  layoutVersion,
  variant,
}) {
  const viewRef = useRef(null);

  const reportLayout = useCallback(() => {
    requestAnimationFrame(() => {
      viewRef.current?.measureInWindow((x, y, width, height) => {
        onOptionLayout?.(option.id, { x, y, width, height });
      });
    });
  }, [onOptionLayout, option.id]);

  useEffect(() => {
    reportLayout();
  }, [layoutVersion, reportLayout]);

  return (
    <Pressable
      onPress={() => onOptionPress?.(option)}
      disabled={option?.disabled}
      accessibilityRole="button"
      accessibilityLabel={option?.accessibilityLabel || option?.label}
    >
      {({ pressed }) => (
        <View
          ref={viewRef}
          collapsable={false}
          onLayout={reportLayout}
          style={[
            variant === 'quick' ? styles.quickAction : styles.listAction,
            (pressed || isActive) ? styles.optionActive : null,
            option?.disabled ? styles.optionDisabled : null,
          ]}
        >
          {children}
        </View>
      )}
    </Pressable>
  );
}

function createStyles(colors) {
  return StyleSheet.create({
    modalRoot: {
      ...StyleSheet.absoluteFillObject,
      zIndex: 120,
    },
    backdrop: {
      ...StyleSheet.absoluteFillObject,
      backgroundColor: colors.scrim,
    },
    overlayLayer: {
      ...StyleSheet.absoluteFillObject,
    },
    menu: {
      position: 'absolute',
      borderRadius: radii.card,
      backgroundColor: colors.surfaceRaised,
      overflow: 'hidden',
      ...shadows.float,
    },
    header: {
      paddingHorizontal: 16,
      paddingTop: 14,
      paddingBottom: 12,
    },
    titleLabel: {
      marginBottom: 3,
      ...textStyles.eyebrowTight,
      color: colors.textMuted,
    },
    title: {
      ...type.title,
      color: colors.text,
    },
    subtitle: {
      marginTop: 4,
      ...type.meta,
      color: colors.textMuted,
    },
    section: {
      paddingHorizontal: 8,
      paddingBottom: 8,
      gap: 4,
    },
    sectionDivider: {
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: colors.divider,
      paddingTop: 8,
    },
    quickRow: {
      flexDirection: 'row',
      gap: 8,
    },
    quickAction: {
      flex: 1,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: radii.media,
      paddingHorizontal: 10,
      paddingVertical: 12,
      gap: 8,
    },
    quickIconShell: {
      width: 40,
      height: 40,
      borderRadius: 20,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.chip,
    },
    quickLabel: {
      ...type.label,
      fontSize: 13,
      color: colors.text,
    },
    listAction: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 12,
      borderRadius: radii.media,
      paddingHorizontal: 10,
      paddingVertical: 10,
    },
    listIconShell: {
      width: 36,
      height: 36,
      borderRadius: 18,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.chip,
    },
    listLabel: {
      flex: 1,
      ...type.label,
      color: colors.text,
    },
    optionActive: {
      backgroundColor: colors.chip,
    },
    optionDisabled: {
      opacity: 0.55,
    },
  });
}
