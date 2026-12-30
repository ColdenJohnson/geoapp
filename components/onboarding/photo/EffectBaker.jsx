// Draws an effect into a photo, on the canvas of a web view nobody sees: the app has no other way to change an image's colors.
// `ref.bake(base64, layers, quality)` resolves to the new JPEG, also base64.
import React, { forwardRef, useImperativeHandle, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { WebView } from 'react-native-webview';

const TIMEOUT_MS = 10000;
const PAGE = '<!DOCTYPE html><html><body></body></html>';
// Runs in the page. Sent along with every photo rather than put in the page, where it wasn't there yet when onLoadEnd came.
const BAKE = `(photo, layers, quality) => {
  const send = (data) => window.ReactNativeWebView.postMessage(data);
  const image = new Image();
  image.onerror = () => send('');
  image.onload = () => {
    const canvas = document.createElement('canvas');
    canvas.width = image.naturalWidth;
    canvas.height = image.naturalHeight;
    const context = canvas.getContext('2d');
    context.drawImage(image, 0, 0);
    for (const [mode, color] of layers) {
      context.globalCompositeOperation = mode;
      context.fillStyle = color;
      context.fillRect(0, 0, canvas.width, canvas.height);
    }
    send(canvas.toDataURL('image/jpeg', quality).split(',')[1] || '');
  };
  image.src = 'data:image/jpeg;base64,' + photo;
}`;

const EffectBaker = forwardRef(function EffectBaker(props, ref) {
  const web = useRef(null);
  const isLoaded = useRef(false);
  const job = useRef(null);
  const [life, setLife] = useState(0);
  const start = () => {
    if (isLoaded.current && job.current) web.current?.injectJavaScript(`(${BAKE})(${job.current.args}); true;`);
  };

  useImperativeHandle(ref, () => ({
    bake: (photo, layers, quality) => new Promise((resolve, reject) => {
      const timer = globalThis.setTimeout(() => job.current?.finish(''), TIMEOUT_MS);
      job.current = {
        args: [photo, layers, quality].map((arg) => JSON.stringify(arg)).join(','),
        finish: (data) => {
          globalThis.clearTimeout(timer);
          job.current = null;
          if (data) resolve(data);
          else reject(new Error('Could not draw the effect'));
        },
      };
      start();
    }),
  }), []);

  return (
    <View pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={styles.hidden}>
      <WebView
        key={life}
        ref={web}
        source={{ html: PAGE }}
        onLoadEnd={() => { isLoaded.current = true; start(); }}
        onMessage={(event) => job.current?.finish(event.nativeEvent.data)}
        // iOS ends web pages when memory is short: start a new one, which picks the job up again.
        onContentProcessDidTerminate={() => { isLoaded.current = false; setLife((now) => now + 1); }}
      />
    </View>
  );
});

export default EffectBaker;

const styles = StyleSheet.create({
  hidden: { position: 'absolute', width: 1, height: 1, opacity: 0 },
});
