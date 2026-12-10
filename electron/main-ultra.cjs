/**
 * Atomic Frontline Ultra desktop entry.
 *
 * This file is only used by the Ultra electron-builder target. It sets the edition flags before
 * loading the shared desktop shell, so the original Atomic Frontline build keeps its own entry,
 * app name, user-data folder, port, and window title.
 */
process.env.ATOMIC_EDITION = 'ultra';
process.env.ATOMIC_ENTRY = 'ultra.html';
process.env.ATOMIC_APP_NAME = 'Atomic Frontline Ultra';
process.env.ATOMIC_WINDOW_TITLE = 'Atomic Frontline Ultra';
process.env.ATOMIC_APP_ID = 'com.atomicfrontline.ultra';
process.env.ATOMIC_PORT = process.env.ATOMIC_PORT || '45174';

require('./main.cjs');
