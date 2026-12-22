// Draft text, selection and @mention suggestions for the viewer's comment composer.
// The mention list floats above the input; it can be tapped or dragged over (touch-and-slide to pick).
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useWindowDimensions } from 'react-native';

import {
  buildMentionCandidates,
  createMentionDismissKey,
  filterMentionCandidates,
  findActiveMention,
  replaceActiveMention,
} from '@/lib/commentMentions';
import { tap } from '@/lib/haptics';
import { space } from '@/theme/tokens';
import {
  COMMENT_MAX_LENGTH,
  COMMENT_MAX_LINES,
  MENTION_PICKER_ROW_HEIGHT,
  MENTION_PICKER_WIDTH,
  estimateMentionAnchorOffset,
  normalizeHandle,
} from '@/components/photo/photoUtils';

export default function useMentionComposer({ friends, photoId, safeRef }) {
  const { width: windowWidth, height: windowHeight } = useWindowDimensions();
  const [draft, setDraft] = useState('');
  const [selection, setSelection] = useState({ start: 0, end: 0 });
  const [dismissedKey, setDismissedKey] = useState(null);
  const [anchor, setAnchor] = useState(null);
  const [scrollOffset, setScrollOffset] = useState(0);
  const [draggedUid, setDraggedUid] = useState(null);

  const inputWrapRef = useRef(null);
  const inputRef = useRef(null);
  const dragMovedRef = useRef(false);
  const scrollOffsetRef = useRef(0);

  const candidates = useMemo(() => buildMentionCandidates(friends), [friends]);
  const activeMention = useMemo(() => findActiveMention(draft, selection.start), [draft, selection.start]);
  const activeDismissKey = useMemo(() => createMentionDismissKey(activeMention), [activeMention]);
  const suggestions = useMemo(() => {
    if (!activeMention) return [];
    if (activeDismissKey && activeDismissKey === dismissedKey) return [];
    return filterMentionCandidates(candidates, activeMention.query);
  }, [activeMention, activeDismissKey, candidates, dismissedKey]);
  const pickerVisible = Boolean(activeMention && suggestions.length > 0);
  const pickerHeight = Math.min(suggestions.length, 3) * MENTION_PICKER_ROW_HEIGHT;
  const pickerLeft = useMemo(() => {
    if (!pickerVisible || !anchor || !activeMention) return space.s4;
    const offsetLeft = estimateMentionAnchorOffset(draft, activeMention.start, anchor.width);
    const desiredLeft = anchor.x + offsetLeft - 28;
    return Math.max(
      space.s2,
      Math.min(desiredLeft, Math.max(space.s2, windowWidth - MENTION_PICKER_WIDTH - space.s2))
    );
  }, [activeMention, anchor, draft, pickerVisible, windowWidth]);
  const pickerTop = useMemo(() => {
    if (!pickerVisible || !anchor) return space.s2;
    return Math.max(space.s2, anchor.y - pickerHeight - space.s1);
  }, [anchor, pickerHeight, pickerVisible]);

  useEffect(() => {
    scrollOffsetRef.current = scrollOffset;
  }, [scrollOffset]);

  useEffect(() => {
    setSelection({ start: 0, end: 0 });
    setDismissedKey(null);
    setScrollOffset(0);
    setDraggedUid(null);
  }, [photoId]);

  const measureAnchor = useCallback(() => {
    const safeNode = safeRef.current;
    const inputNode = inputWrapRef.current;
    if (!safeNode?.measureInWindow || !inputNode?.measureInWindow) return;

    safeNode.measureInWindow((safeX, safeY) => {
      inputNode.measureInWindow((inputX, inputY, inputWidth) => {
        setAnchor({
          x: Math.max(0, inputX - safeX),
          y: Math.max(0, inputY - safeY),
          width: inputWidth,
        });
      });
    });
  }, [safeRef]);

  useEffect(() => {
    if (pickerVisible) measureAnchor();
  }, [measureAnchor, pickerVisible, draft, selection.start, windowHeight, windowWidth]);

  useEffect(() => {
    if (!pickerVisible) {
      setDraggedUid(null);
      setScrollOffset(0);
    }
  }, [pickerVisible]);

  const dismissPicker = useCallback(() => {
    if (!activeDismissKey) return;
    setDismissedKey(activeDismissKey);
    setDraggedUid(null);
  }, [activeDismissKey]);

  const changeDraft = useCallback((nextValue) => {
    const nextDraft = typeof nextValue === 'string'
      ? nextValue.split('\n').slice(0, COMMENT_MAX_LINES).join('\n').slice(0, COMMENT_MAX_LENGTH)
      : '';
    setDraft(nextDraft);
    setSelection((current) => {
      const nextStart = Math.min(current?.start ?? 0, nextDraft.length);
      const nextEnd = Math.min(current?.end ?? nextStart, nextDraft.length);
      return { start: nextStart, end: nextEnd };
    });
    setDismissedKey(null);
  }, []);

  const changeSelection = useCallback((event) => {
    const next = event?.nativeEvent?.selection;
    const start = Number.isFinite(next?.start) ? next.start : 0;
    const end = Number.isFinite(next?.end) ? next.end : start;
    setSelection({ start, end });
  }, []);

  const selectMention = useCallback((friend) => {
    if (!activeMention || !friend?.mentionHandle) return;

    const replacement = replaceActiveMention(draft, activeMention, friend.mentionHandle);
    setDraft(replacement.text);
    setSelection({ start: replacement.selection, end: replacement.selection });
    setDismissedKey(null);
    setDraggedUid(null);
    setScrollOffset(0);
    inputRef.current?.focus?.();
    tap();
  }, [activeMention, draft]);

  const updateDraggedFromTouch = useCallback((event) => {
    if (!suggestions.length) return;
    const locationY = event?.nativeEvent?.locationY;
    if (!Number.isFinite(locationY)) return;

    const contentY = locationY + scrollOffsetRef.current;
    const nextIndex = Math.max(0, Math.floor(contentY / MENTION_PICKER_ROW_HEIGHT));
    const nextUid = suggestions[nextIndex]?.uid || null;

    setDraggedUid((current) => {
      if (current === nextUid) return current;
      if (nextUid) tap();
      return nextUid;
    });
  }, [suggestions]);

  const touchStart = useCallback((event) => {
    dragMovedRef.current = false;
    updateDraggedFromTouch(event);
  }, [updateDraggedFromTouch]);

  const touchMove = useCallback((event) => {
    dragMovedRef.current = true;
    updateDraggedFromTouch(event);
  }, [updateDraggedFromTouch]);

  const touchEnd = useCallback(() => {
    if (dragMovedRef.current) {
      const selectedFriend = suggestions.find((item) => item?.uid === draggedUid) || null;
      if (selectedFriend) selectMention(selectedFriend);
    }
    dragMovedRef.current = false;
    setDraggedUid(null);
  }, [draggedUid, selectMention, suggestions]);

  const touchCancel = useCallback(() => {
    dragMovedRef.current = false;
    setDraggedUid(null);
  }, []);

  // "Reply" prefixes the draft with @handle and focuses the input.
  const reply = useCallback((comment) => {
    const normalizedHandle = normalizeHandle(comment?.created_by_handle);
    if (!normalizedHandle) return;
    const mentionPrefix = `@${normalizedHandle}`;

    setDraft((currentDraft) => {
      const draftText = typeof currentDraft === 'string' ? currentDraft : '';
      const trimmedStart = draftText.trimStart();
      let nextDraft = draftText;
      if (!(trimmedStart === mentionPrefix || trimmedStart.startsWith(`${mentionPrefix} `))) {
        nextDraft = draftText.trim() ? `${mentionPrefix} ${draftText}` : `${mentionPrefix} `;
      }
      setSelection({ start: nextDraft.length, end: nextDraft.length });
      setDismissedKey(null);
      requestAnimationFrame(() => {
        inputRef.current?.focus?.();
      });
      return nextDraft;
    });
  }, []);

  // Loads existing text into the input for editing and focuses it.
  const setText = useCallback((text) => {
    setDraft(text);
    setSelection({ start: text.length, end: text.length });
    requestAnimationFrame(() => { inputRef.current?.focus?.(); });
  }, []);

  const clear = useCallback(() => {
    setDraft('');
    setSelection({ start: 0, end: 0 });
    setDismissedKey(null);
    setDraggedUid(null);
  }, []);

  return {
    draft,
    selection,
    inputRef,
    inputWrapRef,
    changeDraft,
    changeSelection,
    measureAnchor,
    clear,
    reply,
    setText,
    picker: {
      visible: pickerVisible,
      suggestions,
      left: pickerLeft,
      top: pickerTop,
      height: pickerHeight,
      draggedUid,
      dismiss: dismissPicker,
      select: selectMention,
      onScroll: setScrollOffset,
      touchStart,
      touchMove,
      touchEnd,
      touchCancel,
    },
  };
}
