import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  FileText,
  ImagePlus,
  KeyRound,
  LogOut,
  Plus,
  Save,
  Shield,
  ShieldAlert,
  Trash2,
  Upload,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import type {
  AdminAuthState,
  BuildArtifact,
  BuildsState,
  BuildSlot,
  GalleryItem,
  SiteContent,
  UpdatePost,
} from '../types';
import {
  endSession,
  firebaseCredentialError,
  signInWithGoogle,
} from '../services/firebaseClient';
import {
  clearLocalAdminSession,
  deleteGalleryItem,
  deleteUpdatePost,
  disableBuildSlot,
  formatBytes,
  isAndroidSlot,
  publishGitHubReleaseBuild,
  publishUpdatePost,
  saveBuildMetadataOnly,
  saveSiteContent,
  unlockAdminWithCode,
  uploadBuildBinary,
  uploadGalleryMedia,
  uploadSiteAsset,
} from '../services/siteService';

interface AdminPageProps {
  user: User | null;
  adminAuth: AdminAuthState;
  builds: BuildsState;
  gallery: GalleryItem[];
  updates: UpdatePost[];
  content: SiteContent;
  onAdminAuthChange: (next: AdminAuthState) => void;
  onRefreshAll: () => Promise<void>;
}

type AdminTab = 'builds' | 'gallery' | 'updates' | 'content';

export const AdminPage: React.FC<AdminPageProps> = ({
  user,
  adminAuth,
  builds,
  gallery,
  updates,
  content,
  onAdminAuthChange,
  onRefreshAll,
}) => {
  const [tab, setTab] = useState<AdminTab>('builds');
  const [authCode, setAuthCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const getArtifactForSlot = (slot: BuildSlot): BuildArtifact => {
    if (slot === 'android') return builds.android;
    if (slot === 'android-1-0-1') return builds.android101;
    if (slot === 'android-legacy') return builds.androidLegacy;
    if (slot === 'pc-installer') return builds.pcInstaller;
    if (slot === 'pc-installer-legacy') return builds.pcInstallerLegacy;
    if (slot === 'pc-portable-legacy') return builds.pcPortableLegacy;
    return builds.pcPortable;
  };

  // Build upload state
  const [selectedSlot, setSelectedSlot] = useState<BuildSlot>('android');
  const currentArtifact: BuildArtifact = getArtifactForSlot(selectedSlot);

  const [buildFile, setBuildFile] = useState<File | null>(null);
  const [githubReleaseUrl, setGithubReleaseUrl] = useState('');
  const [buildVersion, setBuildVersion] = useState(currentArtifact.version || '1.0.0');
  const [buildDate, setBuildDate] = useState(
    currentArtifact.releaseDate && currentArtifact.releaseDate !== 'Pending Upload'
      ? currentArtifact.releaseDate
      : new Date().toISOString().slice(0, 10),
  );
  const [buildMinReq, setBuildMinReq] = useState(currentArtifact.minRequirement);
  const [buildMinSpecs, setBuildMinSpecs] = useState(currentArtifact.systemRequirements.minimum.join('\n'));
  const [buildRecSpecs, setBuildRecSpecs] = useState(currentArtifact.systemRequirements.recommended.join('\n'));
  const [buildNotes, setBuildNotes] = useState(currentArtifact.releaseNotes.join('\n'));
  const [uploadPct, setUploadPct] = useState<number | null>(null);

  // Gallery upload state
  const [mediaFile, setMediaFile] = useState<File | null>(null);
  const [mediaType, setMediaType] = useState<'screenshot' | 'video'>('screenshot');
  const [mediaTitle, setMediaTitle] = useState('');
  const [mediaCaption, setMediaCaption] = useState('');
  const [mediaCategory, setMediaCategory] = useState('In-Match Screenshot');

  // Update post state
  const [updTag, setUpdTag] = useState('PATCH');
  const [updVersion, setUpdVersion] = useState('1.0.1');
  const [updDate, setUpdDate] = useState(new Date().toISOString().slice(0, 10));
  const [updTitle, setUpdTitle] = useState('');
  const [updSummary, setUpdSummary] = useState('');
  const [updBody, setUpdBody] = useState('');

  // Editable CMS content draft
  const [draft, setDraft] = useState<SiteContent>(content);

  useEffect(() => {
    setDraft(content);
  }, [content]);

  useEffect(() => {
    const art = getArtifactForSlot(selectedSlot);
    setBuildVersion(art.version || '1.0.0');
    setBuildDate(
      art.releaseDate && art.releaseDate !== 'Pending Upload'
        ? art.releaseDate
        : new Date().toISOString().slice(0, 10),
    );
    setBuildMinReq(art.minRequirement);
    setBuildMinSpecs(art.systemRequirements.minimum.join('\n'));
    setBuildRecSpecs(art.systemRequirements.recommended.join('\n'));
    setBuildNotes(art.releaseNotes.join('\n'));
  }, [builds, selectedSlot]);

  const syncSlotFields = (slot: BuildSlot) => {
    setSelectedSlot(slot);
    setBuildFile(null);
    setGithubReleaseUrl('');
    const art = getArtifactForSlot(slot);
    setBuildVersion(art.version || '1.0.0');
    setBuildDate(
      art.releaseDate && art.releaseDate !== 'Pending Upload'
        ? art.releaseDate
        : new Date().toISOString().slice(0, 10),
    );
    setBuildMinReq(art.minRequirement);
    setBuildMinSpecs(art.systemRequirements.minimum.join('\n'));
    setBuildRecSpecs(art.systemRequirements.recommended.join('\n'));
    setBuildNotes(art.releaseNotes.join('\n'));
  };

  const handleGoogleAuth = async () => {
    setBusy(true);
    setNotice(null);
    try {
      await signInWithGoogle();
    } catch (err) {
      setNotice({ type: 'err', text: firebaseCredentialError(err) });
    } finally {
      setBusy(false);
    }
  };

  const handleVerifyAdminCode = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) {
      setNotice({ type: 'err', text: 'Sign in with Google first.' });
      return;
    }
    setBusy(true);
    setNotice(null);
    try {
      const next = await unlockAdminWithCode(user, authCode);
      setAuthCode('');
      onAdminAuthChange(next);
      setNotice({ type: 'ok', text: 'Administrator clearance granted.' });
    } catch (err) {
      setNotice({ type: 'err', text: err instanceof Error ? err.message : 'Verification failed.' });
    } finally {
      setBusy(false);
    }
  };

  const handleUploadBuild = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setNotice(null);
    try {
      const minArr = buildMinSpecs.split('\n').map((s) => s.trim()).filter(Boolean);
      const recArr = buildRecSpecs.split('\n').map((s) => s.trim()).filter(Boolean);
      const notesArr = buildNotes.split('\n').map((s) => s.trim()).filter(Boolean);

      if (buildFile) {
        setUploadPct(0);
        await uploadBuildBinary(
          selectedSlot,
          buildFile,
          {
            version: buildVersion.trim() || '1.0.0',
            releaseDate: buildDate.trim() || new Date().toISOString().slice(0, 10),
            minRequirement: buildMinReq.trim(),
            systemRequirements: { minimum: minArr, recommended: recArr },
            releaseNotes: notesArr,
          },
          adminAuth,
          (pct) => setUploadPct(pct),
        );
        setBuildFile(null);
        setUploadPct(null);
        setNotice({ type: 'ok', text: `Published ${buildFile.name} (v${buildVersion}) cleanly.` });
      } else if (githubReleaseUrl.trim()) {
        const published = await publishGitHubReleaseBuild(
          selectedSlot,
          githubReleaseUrl.trim(),
          {
            version: buildVersion.trim() || '1.0.0',
            releaseDate: buildDate.trim() || new Date().toISOString().slice(0, 10),
            minRequirement: buildMinReq.trim(),
            systemRequirements: { minimum: minArr, recommended: recArr },
            releaseNotes: notesArr,
          },
          adminAuth,
        );
        setGithubReleaseUrl('');
        setNotice({ type: 'ok', text: `Verified & published GitHub Release asset ${published.fileName} (${published.sizeLabel}).` });
      } else {
        await saveBuildMetadataOnly(
          selectedSlot,
          {
            ...currentArtifact,
            version: buildVersion.trim() || currentArtifact.version,
            releaseDate: buildDate.trim() || currentArtifact.releaseDate,
            minRequirement: buildMinReq.trim(),
            systemRequirements: { minimum: minArr, recommended: recArr },
            releaseNotes: notesArr,
            updatedAt: new Date().toISOString(),
          },
          adminAuth,
        );
        setNotice({ type: 'ok', text: 'Updated build metadata in Firestore.' });
      }
      await onRefreshAll();
    } catch (err) {
      setUploadPct(null);
      setNotice({ type: 'err', text: err instanceof Error ? err.message : 'Failed to publish build.' });
    } finally {
      setBusy(false);
    }
  };

  const handleMarkComingSoon = async () => {
    setBusy(true);
    setNotice(null);
    try {
      await disableBuildSlot(selectedSlot, adminAuth);
      await onRefreshAll();
      setNotice({ type: 'ok', text: `Marked ${selectedSlot} as Coming Soon / unavailable.` });
    } catch (err) {
      setNotice({ type: 'err', text: err instanceof Error ? err.message : 'Unable to disable build.' });
    } finally {
      setBusy(false);
    }
  };

  const handleUploadMedia = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!mediaFile) {
      setNotice({ type: 'err', text: 'Select a screenshot or video file to upload.' });
      return;
    }
    setBusy(true);
    setNotice(null);
    setUploadPct(0);
    try {
      await uploadGalleryMedia(
        mediaFile,
        {
          type: mediaType,
          title: mediaTitle,
          caption: mediaCaption,
          category: mediaCategory,
        },
        adminAuth,
        (pct) => setUploadPct(pct),
      );
      setMediaFile(null);
      setMediaTitle('');
      setMediaCaption('');
      setUploadPct(null);
      await onRefreshAll();
      setNotice({ type: 'ok', text: 'Media published to official gallery.' });
    } catch (err) {
      setUploadPct(null);
      setNotice({ type: 'err', text: err instanceof Error ? err.message : 'Media upload failed.' });
    } finally {
      setBusy(false);
    }
  };

  const handlePublishUpdate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!updTitle.trim() || !updSummary.trim()) return;
    setBusy(true);
    setNotice(null);
    try {
      await publishUpdatePost(
        {
          tag: updTag.trim() || 'UPDATE',
          version: updVersion.trim() || '1.0.0',
          date: updDate.trim() || new Date().toISOString().slice(0, 10),
          title: updTitle.trim(),
          summary: updSummary.trim(),
          body: updBody.split('\n').map((s) => s.trim()).filter(Boolean),
          author: user?.displayName || 'ATOMIC FRONTLINE COMMAND',
          createdAt: Date.now(),
        },
        adminAuth,
      );
      setUpdTitle('');
      setUpdSummary('');
      setUpdBody('');
      await onRefreshAll();
      setNotice({ type: 'ok', text: 'Update dispatch published.' });
    } catch (err) {
      setNotice({ type: 'err', text: err instanceof Error ? err.message : 'Failed to publish update.' });
    } finally {
      setBusy(false);
    }
  };

  const handleSaveContent = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setNotice(null);
    try {
      await saveSiteContent(draft, adminAuth);
      await onRefreshAll();
      setNotice({ type: 'ok', text: 'Website content saved to Firestore.' });
    } catch (err) {
      setNotice({ type: 'err', text: err instanceof Error ? err.message : 'Failed to save content.' });
    } finally {
      setBusy(false);
    }
  };

  const handleBrandingUpload = async (assetKey: 'logo' | 'heroImage' | 'heroVideo', file: File) => {
    setBusy(true);
    setNotice(null);
    setUploadPct(0);
    try {
      const url = await uploadSiteAsset(assetKey, file, adminAuth, (pct) => setUploadPct(pct));
      setUploadPct(null);
      const next = {
        ...draft,
        ...(assetKey === 'logo' ? { logoUrl: url } : {}),
        ...(assetKey === 'heroImage' ? { heroImageUrl: url } : {}),
        ...(assetKey === 'heroVideo' ? { heroVideoUrl: url } : {}),
      };
      setDraft(next);
      await saveSiteContent(next, adminAuth);
      await onRefreshAll();
      setNotice({ type: 'ok', text: `Uploaded and applied ${assetKey}.` });
    } catch (err) {
      setUploadPct(null);
      setNotice({ type: 'err', text: err instanceof Error ? err.message : 'Asset upload failed.' });
    } finally {
      setBusy(false);
    }
  };

  // Unauthorized / Unauthenticated Gate
  if (!user || !adminAuth.isAdmin) {
    return (
      <div className="pt-28 pb-24 bg-[#101114] text-[#F3F3F3]">
        <div className="max-w-xl mx-auto px-4 sm:px-6">
          <div className="bg-[#181A1E] border border-[#F3F3F3]/15 p-8 space-y-6">
            <div className="flex items-start gap-3 border-b border-[#F3F3F3]/10 pb-5">
              <ShieldAlert className="w-7 h-7 text-[#D6A34A] shrink-0 mt-0.5" />
              <div>
                <p className="font-tactical text-xs tracking-[0.22em] uppercase text-[#D6A34A]">
                  RESTRICTED CONSOLE // SERVER-SIDE AUTHORIZATION
                </p>
                <h1 className="font-display text-3xl sm:text-4xl font-bold uppercase tracking-wider mt-1">
                  ADMINISTRATOR ACCESS
                </h1>
              </div>
            </div>

            {notice && (
              <div
                className={`p-3 border text-xs flex items-start gap-2 ${
                  notice.type === 'err'
                    ? 'bg-red-950/60 border-red-500/40 text-red-200'
                    : 'bg-[#4B5842]/30 border-[#D6A34A]/40 text-[#F3F3F3]'
                }`}
              >
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{notice.text}</span>
              </div>
            )}

            {!user ? (
              <div className="space-y-4">
                <p className="text-sm text-[#A0A3A8]">
                  Sign in with your Google account and verify your administrator access code below. Normal visitors cannot upload or modify builds.
                </p>
                <button
                  type="button"
                  disabled={busy}
                  onClick={handleGoogleAuth}
                  className="w-full py-3.5 px-4 bg-[#F3F3F3] hover:bg-white text-[#101114] font-display font-bold text-base tracking-[0.12em] uppercase flex items-center justify-center gap-3"
                >
                  CONTINUE WITH GOOGLE
                </button>
              </div>
            ) : (
              <div className="p-4 bg-[#101114] border border-red-500/30 space-y-2">
                <p className="font-tactical text-xs font-bold tracking-[0.18em] uppercase text-red-300">
                  ACCESS DENIED — OPERATOR ACCOUNT NOT AUTHORIZED
                </p>
                <p className="text-xs text-[#A0A3A8]">
                  Signed in as <strong className="text-[#F3F3F3]">{user.email || user.uid}</strong>. Enter the administrator access code below to claim server-side admin privileges.
                </p>
                <p className="text-[11px] font-mono text-[#A0A3A8]/80">UID: {user.uid}</p>
              </div>
            )}

            {/* Admin Access Code below Continue with Google */}
            <form onSubmit={handleVerifyAdminCode} className="pt-4 border-t border-[#F3F3F3]/10 space-y-3">
              <label
                htmlFor="admin-page-code"
                className="flex items-center gap-1.5 font-tactical text-xs font-semibold tracking-[0.18em] uppercase text-[#A0A3A8]"
              >
                <KeyRound className="w-3.5 h-3.5 text-[#D6A34A]" />
                ADMIN ACCESS CODE
              </label>
              <input
                id="admin-page-code"
                type="password"
                autoComplete="off"
                value={authCode}
                onChange={(e) => setAuthCode(e.target.value)}
                placeholder="Enter admin code"
                className="w-full bg-[#101114] border border-[#F3F3F3]/15 px-4 py-3 text-sm text-[#F3F3F3] placeholder:text-[#A0A3A8]/45 focus:outline-none focus:border-[#D6A34A]"
              />
              <button type="submit" disabled={busy || !user} className="af-btn-primary w-full py-3.5 text-sm">
                {busy ? 'VERIFYING ON SERVER...' : 'VERIFY & UNLOCK ADMIN CONSOLE'}
              </button>
            </form>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="pt-28 pb-24 bg-[#101114] text-[#F3F3F3]">
      <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-10 space-y-10">
        {/* Console Header */}
        <header className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-[#F3F3F3]/10 pb-8">
          <div>
            <div className="flex items-center gap-2 font-tactical text-xs tracking-[0.22em] uppercase text-[#D6A34A]">
              <Shield className="w-4 h-4" />
              AUTHORIZED ADMINISTRATOR // {adminAuth.via === 'firebase' ? 'FIREBASE CLOUD STORAGE' : 'SERVER-VERIFIED SESSION'}
            </div>
            <h1 className="font-display text-4xl sm:text-5xl font-extrabold uppercase tracking-wider mt-1">
              COMMAND &amp; DISTRIBUTION CONSOLE
            </h1>
          </div>
          <div className="flex items-center gap-3">
            <span className="text-xs text-[#A0A3A8] hidden sm:inline">{user.email || user.uid}</span>
            <button
              type="button"
              onClick={async () => {
                clearLocalAdminSession();
                await endSession();
                onAdminAuthChange({ checked: true, isAdmin: false, via: 'none', localSessionToken: null });
              }}
              className="af-btn-secondary px-4 py-2 text-xs inline-flex items-center gap-1.5"
            >
              <LogOut className="w-3.5 h-3.5" />
              SIGN OUT
            </button>
          </div>
        </header>

        {adminAuth.via !== 'firebase' && (
          <div className="p-4 bg-[#181A1E] border border-[#D6A34A]/40 text-xs text-[#A0A3A8] space-y-1">
            <p className="font-tactical font-bold tracking-[0.16em] uppercase text-[#D6A34A]">
              CLOUD PERSISTENCE SETUP REQUIRED FOR FIRESTORE WRITES
            </p>
            <p>
              Admin access unlocked cleanly via server verification. To publish cloud edits, gallery items, or build metadata directly from Vercel into Firestore/Storage, deploy Firebase rules &amp; functions (<code className="text-[#F3F3F3]">firebase deploy --only firestore:rules,storage,functions</code>) or add document <code className="text-[#F3F3F3]">admins/{user.uid}</code> in Firestore after deploying rules.
            </p>
          </div>
        )}

        {notice && (
          <div
            className={`p-4 border text-sm flex items-center gap-2.5 ${
              notice.type === 'err'
                ? 'bg-red-950/50 border-red-500/40 text-red-200'
                : 'bg-[#4B5842]/30 border-[#D6A34A]/50 text-[#F3F3F3]'
            }`}
          >
            {notice.type === 'err' ? (
              <AlertCircle className="w-4 h-4 shrink-0" />
            ) : (
              <CheckCircle2 className="w-4 h-4 text-[#D6A34A] shrink-0" />
            )}
            <span>{notice.text}</span>
          </div>
        )}

        {uploadPct !== null && (
          <div className="bg-[#181A1E] border border-[#D6A34A]/50 p-4 space-y-2">
            <div className="flex justify-between text-xs font-tactical uppercase tracking-widest">
              <span>UPLOADING BINARY / ASSET TO STORAGE...</span>
              <span className="text-[#D6A34A]">{uploadPct}%</span>
            </div>
            <div className="h-2 bg-[#101114]">
              <div className="h-full bg-[#D6A34A] transition-all" style={{ width: `${uploadPct}%` }} />
            </div>
          </div>
        )}

        {/* Navigation Tabs */}
        <div className="flex flex-wrap gap-2 border-b border-[#F3F3F3]/10 pb-4">
          {[
            { id: 'builds' as AdminTab, label: 'BUILDS (.APK / .EXE)' },
            { id: 'gallery' as AdminTab, label: 'MEDIA GALLERY' },
            { id: 'updates' as AdminTab, label: 'UPDATES & PATCH NOTES' },
            { id: 'content' as AdminTab, label: 'WEBSITE CONTENT & BRANDING' },
          ].map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`px-5 py-2.5 font-tactical text-xs font-bold tracking-[0.16em] uppercase border transition-colors ${
                tab === t.id
                  ? 'bg-[#D6A34A] text-[#101114] border-[#D6A34A]'
                  : 'bg-[#181A1E] text-[#A0A3A8] border-[#F3F3F3]/10 hover:text-[#F3F3F3]'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        {/* TAB 1: BUILDS & RELEASES */}
        {tab === 'builds' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
            <div className="lg:col-span-4 space-y-3">
              <h2 className="font-display text-2xl font-bold uppercase tracking-wider">SELECT BUILD TARGET</h2>
              {(
                [
                  { slot: 'android' as BuildSlot, label: 'Android Package v1.0.2 (Latest .apk)', art: builds.android },
                  { slot: 'android-1-0-1' as BuildSlot, label: 'Android Package v1.0.1 (Previous .apk)', art: builds.android101 },
                  { slot: 'android-legacy' as BuildSlot, label: 'Android Package v1.0.0 (Legacy .apk)', art: builds.androidLegacy },
                  { slot: 'pc-installer' as BuildSlot, label: 'Windows PC Installer v1.0.2 (.exe)', art: builds.pcInstaller },
                  { slot: 'pc-installer-legacy' as BuildSlot, label: 'Windows PC Installer v1.0.0 (.exe)', art: builds.pcInstallerLegacy },
                  { slot: 'pc-portable' as BuildSlot, label: 'Windows PC Portable v1.0.2 (.exe)', art: builds.pcPortable },
                  { slot: 'pc-portable-legacy' as BuildSlot, label: 'Windows PC Portable v1.0.0 (.exe)', art: builds.pcPortableLegacy },
                ] as const
              ).map((entry) => (
                <button
                  key={entry.slot}
                  type="button"
                  onClick={() => syncSlotFields(entry.slot)}
                  className={`w-full text-left p-5 border transition-colors ${
                    selectedSlot === entry.slot
                      ? 'bg-[#181A1E] border-[#D6A34A]'
                      : 'bg-[#181A1E]/60 border-[#F3F3F3]/10 hover:border-[#F3F3F3]/30'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="font-display text-xl font-bold uppercase tracking-wide">{entry.label}</span>
                    <span className="font-tactical text-[11px] uppercase px-2 py-0.5 border border-[#F3F3F3]/15 text-[#D6A34A]">
                      {entry.art.available ? `v${entry.art.version}` : 'UNAVAILABLE'}
                    </span>
                  </div>
                  <p className="text-xs text-[#A0A3A8] mt-1 truncate">
                    {entry.art.available ? `${entry.art.fileName} (${entry.art.sizeLabel})` : 'No active file'}
                  </p>
                </button>
              ))}
            </div>

            <form
              onSubmit={handleUploadBuild}
              className="lg:col-span-8 bg-[#181A1E] border border-[#F3F3F3]/10 p-6 sm:p-8 space-y-5"
            >
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#F3F3F3]/10 pb-4">
                <h2 className="font-display text-2xl font-bold uppercase tracking-wider">
                  UPLOAD OR UPDATE {selectedSlot.toUpperCase()}
                </h2>
                <button
                  type="button"
                  disabled={busy}
                  onClick={handleMarkComingSoon}
                  className="px-3 py-1.5 text-xs font-tactical uppercase tracking-wider border border-red-500/40 text-red-300 hover:bg-red-950/40"
                >
                  MARK COMING SOON / REMOVE ACTIVE
                </button>
              </div>

              <div className="space-y-2">
                <label className="block font-tactical text-xs tracking-[0.16em] uppercase text-[#A0A3A8]">
                  BUILD BINARY FILE ({isAndroidSlot(selectedSlot) ? '.APK ONLY' : '.EXE ONLY'})
                </label>
                <input
                  type="file"
                  accept={isAndroidSlot(selectedSlot) ? '.apk' : '.exe'}
                  onChange={(e) => setBuildFile(e.target.files?.[0] || null)}
                  className="block w-full text-sm text-[#A0A3A8] file:mr-4 file:py-2.5 file:px-4 file:border-0 file:bg-[#D6A34A] file:text-[#101114] file:font-tactical file:font-bold file:uppercase file:tracking-wider hover:file:bg-[#e3b35c] bg-[#101114] border border-[#F3F3F3]/15 p-2"
                />
                {buildFile && (
                  <p className="text-xs text-[#D6A34A]">
                    Selected: {buildFile.name} ({formatBytes(buildFile.size)})
                  </p>
                )}
              </div>

              <div>
                <label className="block font-tactical text-xs tracking-[0.16em] uppercase text-[#A0A3A8] mb-1">
                  OR GITHUB RELEASE ASSET URL (PUBLIC REPO, UP TO 2 GB FREE)
                </label>
                <input
                  type="url"
                  value={githubReleaseUrl}
                  onChange={(e) => setGithubReleaseUrl(e.target.value)}
                  placeholder={`https://github.com/gowshik18vk-del/Atomic-Frontline/releases/download/v1.0.2/Atomic-Frontline-1.0.2${isAndroidSlot(selectedSlot) ? '.apk' : '-Setup.exe'}`}
                  className="w-full bg-[#101114] border border-[#F3F3F3]/15 px-3 py-2.5 text-sm placeholder:text-[#A0A3A8]/40"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block font-tactical text-xs tracking-[0.16em] uppercase text-[#A0A3A8] mb-1">
                    VERSION NUMBER
                  </label>
                  <input
                    type="text"
                    required
                    value={buildVersion}
                    onChange={(e) => setBuildVersion(e.target.value)}
                    className="w-full bg-[#101114] border border-[#F3F3F3]/15 px-3 py-2.5 text-sm"
                  />
                </div>
                <div>
                  <label className="block font-tactical text-xs tracking-[0.16em] uppercase text-[#A0A3A8] mb-1">
                    RELEASE DATE
                  </label>
                  <input
                    type="date"
                    required
                    value={buildDate}
                    onChange={(e) => setBuildDate(e.target.value)}
                    className="w-full bg-[#101114] border border-[#F3F3F3]/15 px-3 py-2.5 text-sm"
                  />
                </div>
              </div>

              <div>
                <label className="block font-tactical text-xs tracking-[0.16em] uppercase text-[#A0A3A8] mb-1">
                  MINIMUM REQUIREMENT SUMMARY
                </label>
                <input
                  type="text"
                  value={buildMinReq}
                  onChange={(e) => setBuildMinReq(e.target.value)}
                  className="w-full bg-[#101114] border border-[#F3F3F3]/15 px-3 py-2.5 text-sm"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block font-tactical text-xs tracking-[0.16em] uppercase text-[#A0A3A8] mb-1">
                    MINIMUM SPECS (ONE PER LINE)
                  </label>
                  <textarea
                    rows={4}
                    value={buildMinSpecs}
                    onChange={(e) => setBuildMinSpecs(e.target.value)}
                    className="w-full bg-[#101114] border border-[#F3F3F3]/15 px-3 py-2 text-xs"
                  />
                </div>
                <div>
                  <label className="block font-tactical text-xs tracking-[0.16em] uppercase text-[#A0A3A8] mb-1">
                    RECOMMENDED SPECS (ONE PER LINE)
                  </label>
                  <textarea
                    rows={4}
                    value={buildRecSpecs}
                    onChange={(e) => setBuildRecSpecs(e.target.value)}
                    className="w-full bg-[#101114] border border-[#F3F3F3]/15 px-3 py-2 text-xs"
                  />
                </div>
              </div>

              <div>
                <label className="block font-tactical text-xs tracking-[0.16em] uppercase text-[#A0A3A8] mb-1">
                  RELEASE NOTES (ONE PER LINE)
                </label>
                <textarea
                  rows={3}
                  value={buildNotes}
                  onChange={(e) => setBuildNotes(e.target.value)}
                  className="w-full bg-[#101114] border border-[#F3F3F3]/15 px-3 py-2 text-sm"
                />
              </div>

              <button type="submit" disabled={busy} className="af-btn-primary px-6 py-3.5 text-sm inline-flex items-center gap-2">
                <Upload className="w-4 h-4" />
                {buildFile
                  ? 'UPLOAD & PUBLISH NEW BUILD'
                  : githubReleaseUrl.trim()
                    ? 'VERIFY GITHUB RELEASE & PUBLISH'
                    : 'SAVE BUILD METADATA'}
              </button>
            </form>
          </div>
        )}

        {/* TAB 2: GALLERY */}
        {tab === 'gallery' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
            <form
              onSubmit={handleUploadMedia}
              className="lg:col-span-5 bg-[#181A1E] border border-[#F3F3F3]/10 p-6 space-y-4 self-start"
            >
              <h2 className="font-display text-2xl font-bold uppercase tracking-wider flex items-center gap-2">
                <ImagePlus className="w-5 h-5 text-[#D6A34A]" />
                UPLOAD MEDIA ASSET
              </h2>
              <div className="grid grid-cols-2 gap-2">
                {(['screenshot', 'video'] as const).map((t) => (
                  <button
                    key={t}
                    type="button"
                    onClick={() => setMediaType(t)}
                    className={`py-2 font-tactical text-xs uppercase tracking-widest border ${
                      mediaType === t ? 'bg-[#D6A34A] text-[#101114] border-[#D6A34A] font-bold' : 'bg-[#101114] border-[#F3F3F3]/15 text-[#A0A3A8]'
                    }`}
                  >
                    {t}
                  </button>
                ))}
              </div>
              <input
                type="file"
                accept={mediaType === 'screenshot' ? 'image/*' : 'video/mp4,video/webm'}
                onChange={(e) => setMediaFile(e.target.files?.[0] || null)}
                className="block w-full text-xs text-[#A0A3A8] bg-[#101114] border border-[#F3F3F3]/15 p-2 file:mr-3 file:py-1.5 file:px-3 file:border-0 file:bg-[#D6A34A] file:text-[#101114] file:font-tactical file:font-bold file:uppercase"
              />
              <input
                type="text"
                required
                placeholder="Title (e.g., Ashfall City Insertion)"
                value={mediaTitle}
                onChange={(e) => setMediaTitle(e.target.value)}
                className="w-full bg-[#101114] border border-[#F3F3F3]/15 px-3 py-2.5 text-sm"
              />
              <input
                type="text"
                placeholder="Category (e.g., In-Match Screenshot)"
                value={mediaCategory}
                onChange={(e) => setMediaCategory(e.target.value)}
                className="w-full bg-[#101114] border border-[#F3F3F3]/15 px-3 py-2.5 text-sm"
              />
              <textarea
                rows={3}
                placeholder="Caption / context"
                value={mediaCaption}
                onChange={(e) => setMediaCaption(e.target.value)}
                className="w-full bg-[#101114] border border-[#F3F3F3]/15 px-3 py-2 text-sm"
              />
              <button type="submit" disabled={busy} className="af-btn-primary w-full py-3 text-sm">
                PUBLISH TO GALLERY
              </button>
            </form>

            <div className="lg:col-span-7 space-y-4">
              <h2 className="font-display text-2xl font-bold uppercase tracking-wider">
                PUBLISHED GALLERY ({gallery.length})
              </h2>
              {gallery.length === 0 ? (
                <div className="bg-[#181A1E] border border-[#F3F3F3]/10 p-8 text-sm text-[#A0A3A8]">
                  No custom screenshots or videos uploaded yet.
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  {gallery.map((item) => (
                    <div key={item.id} className="bg-[#181A1E] border border-[#F3F3F3]/10 overflow-hidden">
                      <div className="aspect-video bg-[#101114]">
                        {item.type === 'video' ? (
                          <video src={item.url} controls className="w-full h-full object-cover" />
                        ) : (
                          <img src={item.url} alt={item.title} className="w-full h-full object-cover" />
                        )}
                      </div>
                      <div className="p-3 flex items-center justify-between gap-2">
                        <div className="min-w-0">
                          <p className="font-display text-base font-bold uppercase truncate">{item.title}</p>
                          <p className="text-[11px] text-[#A0A3A8] uppercase">{item.category}</p>
                        </div>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={async () => {
                            setBusy(true);
                            try {
                              await deleteGalleryItem(item, adminAuth);
                              await onRefreshAll();
                            } finally {
                              setBusy(false);
                            }
                          }}
                          className="p-2 text-red-300 hover:bg-red-950/50 border border-red-500/30"
                          aria-label={`Delete ${item.title}`}
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {/* TAB 3: UPDATES */}
        {tab === 'updates' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
            <form
              onSubmit={handlePublishUpdate}
              className="lg:col-span-5 bg-[#181A1E] border border-[#F3F3F3]/10 p-6 space-y-4 self-start"
            >
              <h2 className="font-display text-2xl font-bold uppercase tracking-wider flex items-center gap-2">
                <FileText className="w-5 h-5 text-[#D6A34A]" />
                PUBLISH PATCH NOTES
              </h2>
              <div className="grid grid-cols-3 gap-3">
                <input
                  type="text"
                  placeholder="Tag (PATCH)"
                  value={updTag}
                  onChange={(e) => setUpdTag(e.target.value)}
                  className="bg-[#101114] border border-[#F3F3F3]/15 px-3 py-2 text-xs uppercase"
                />
                <input
                  type="text"
                  placeholder="Version"
                  value={updVersion}
                  onChange={(e) => setUpdVersion(e.target.value)}
                  className="bg-[#101114] border border-[#F3F3F3]/15 px-3 py-2 text-xs"
                />
                <input
                  type="date"
                  value={updDate}
                  onChange={(e) => setUpdDate(e.target.value)}
                  className="bg-[#101114] border border-[#F3F3F3]/15 px-2 py-2 text-xs"
                />
              </div>
              <input
                type="text"
                required
                placeholder="Update headline"
                value={updTitle}
                onChange={(e) => setUpdTitle(e.target.value)}
                className="w-full bg-[#101114] border border-[#F3F3F3]/15 px-3 py-2.5 text-sm"
              />
              <textarea
                rows={2}
                required
                placeholder="Executive summary"
                value={updSummary}
                onChange={(e) => setUpdSummary(e.target.value)}
                className="w-full bg-[#101114] border border-[#F3F3F3]/15 px-3 py-2 text-sm"
              />
              <textarea
                rows={5}
                placeholder="Changelog bullets (one per line)"
                value={updBody}
                onChange={(e) => setUpdBody(e.target.value)}
                className="w-full bg-[#101114] border border-[#F3F3F3]/15 px-3 py-2 text-sm"
              />
              <button type="submit" disabled={busy} className="af-btn-primary w-full py-3 text-sm inline-flex items-center justify-center gap-2">
                <Plus className="w-4 h-4" />
                PUBLISH DISPATCH
              </button>
            </form>

            <div className="lg:col-span-7 space-y-3">
              <h2 className="font-display text-2xl font-bold uppercase tracking-wider">PUBLISHED UPDATES</h2>
              {updates.map((u) => (
                <div key={u.id} className="bg-[#181A1E] border border-[#F3F3F3]/10 p-5 flex items-start justify-between gap-4">
                  <div>
                    <div className="text-xs font-tactical uppercase text-[#D6A34A]">
                      {u.tag} // VER {u.version} · {u.date}
                    </div>
                    <h3 className="font-display text-xl font-bold uppercase mt-1">{u.title}</h3>
                    <p className="text-xs text-[#A0A3A8] mt-1">{u.summary}</p>
                  </div>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={async () => {
                      setBusy(true);
                      try {
                        await deleteUpdatePost(u.id, adminAuth);
                        await onRefreshAll();
                      } finally {
                        setBusy(false);
                      }
                    }}
                    className="p-2 text-red-300 border border-red-500/30 hover:bg-red-950/40 shrink-0"
                    aria-label={`Delete ${u.title}`}
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* TAB 4: WEBSITE CONTENT & BRANDING */}
        {tab === 'content' && (
          <form onSubmit={handleSaveContent} className="bg-[#181A1E] border border-[#F3F3F3]/10 p-6 sm:p-8 space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#F3F3F3]/10 pb-4">
              <h2 className="font-display text-2xl font-bold uppercase tracking-wider">
                WEBSITE CONTENT &amp; BRAND ASSETS
              </h2>
              <button type="submit" disabled={busy} className="af-btn-primary px-6 py-2.5 text-sm inline-flex items-center gap-2">
                <Save className="w-4 h-4" />
                SAVE ALL CONTENT
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div className="bg-[#101114] border border-[#F3F3F3]/10 p-4 space-y-2">
                <label className="block font-tactical text-xs uppercase text-[#D6A34A]">GAME LOGO IMAGE</label>
                <input
                  type="file"
                  accept="image/*"
                  onChange={(e) => e.target.files?.[0] && handleBrandingUpload('logo', e.target.files[0])}
                  className="text-xs w-full text-[#A0A3A8]"
                />
              </div>
              <div className="bg-[#101114] border border-[#F3F3F3]/10 p-4 space-y-2">
                <label className="block font-tactical text-xs uppercase text-[#D6A34A]">HERO ARTWORK IMAGE</label>
                <input
                  type="file"
                  accept="image/*"
                  onChange={(e) => e.target.files?.[0] && handleBrandingUpload('heroImage', e.target.files[0])}
                  className="text-xs w-full text-[#A0A3A8]"
                />
              </div>
              <div className="bg-[#101114] border border-[#F3F3F3]/10 p-4 space-y-2">
                <label className="block font-tactical text-xs uppercase text-[#D6A34A]">HERO LOOP VIDEO (.MP4/.WEBM)</label>
                <input
                  type="file"
                  accept="video/mp4,video/webm"
                  onChange={(e) => e.target.files?.[0] && handleBrandingUpload('heroVideo', e.target.files[0])}
                  className="text-xs w-full text-[#A0A3A8]"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block font-tactical text-xs uppercase text-[#A0A3A8] mb-1">GAME TITLE</label>
                <input
                  type="text"
                  value={draft.gameName}
                  onChange={(e) => setDraft({ ...draft, gameName: e.target.value })}
                  className="w-full bg-[#101114] border border-[#F3F3F3]/15 px-3 py-2.5 text-sm"
                />
              </div>
              <div>
                <label className="block font-tactical text-xs uppercase text-[#A0A3A8] mb-1">HERO TAGLINE</label>
                <input
                  type="text"
                  value={draft.tagline}
                  onChange={(e) => setDraft({ ...draft, tagline: e.target.value })}
                  className="w-full bg-[#101114] border border-[#F3F3F3]/15 px-3 py-2.5 text-sm"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block font-tactical text-xs uppercase text-[#A0A3A8] mb-1">INTRO HEADLINE</label>
                <input
                  type="text"
                  value={draft.introTitle}
                  onChange={(e) => setDraft({ ...draft, introTitle: e.target.value })}
                  className="w-full bg-[#101114] border border-[#F3F3F3]/15 px-3 py-2.5 text-sm"
                />
              </div>
              <div>
                <label className="block font-tactical text-xs uppercase text-[#A0A3A8] mb-1">COPYRIGHT TEXT</label>
                <input
                  type="text"
                  value={draft.copyrightText}
                  onChange={(e) => setDraft({ ...draft, copyrightText: e.target.value })}
                  className="w-full bg-[#101114] border border-[#F3F3F3]/15 px-3 py-2.5 text-sm"
                />
              </div>
            </div>

            <div>
              <label className="block font-tactical text-xs uppercase text-[#A0A3A8] mb-1">GAME DESCRIPTION (HOME INTRO)</label>
              <textarea
                rows={3}
                value={draft.introBody}
                onChange={(e) => setDraft({ ...draft, introBody: e.target.value })}
                className="w-full bg-[#101114] border border-[#F3F3F3]/15 px-3 py-2 text-sm"
              />
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block font-tactical text-xs uppercase text-[#A0A3A8] mb-1">ABOUT — OVERVIEW</label>
                <textarea
                  rows={3}
                  value={draft.aboutOverviewBody}
                  onChange={(e) => setDraft({ ...draft, aboutOverviewBody: e.target.value })}
                  className="w-full bg-[#101114] border border-[#F3F3F3]/15 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block font-tactical text-xs uppercase text-[#A0A3A8] mb-1">ABOUT — GAMEPLAY CONCEPT</label>
                <textarea
                  rows={3}
                  value={draft.aboutConceptBody}
                  onChange={(e) => setDraft({ ...draft, aboutConceptBody: e.target.value })}
                  className="w-full bg-[#101114] border border-[#F3F3F3]/15 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block font-tactical text-xs uppercase text-[#A0A3A8] mb-1">ABOUT — ENVIRONMENTS</label>
                <textarea
                  rows={3}
                  value={draft.aboutEnvironmentBody}
                  onChange={(e) => setDraft({ ...draft, aboutEnvironmentBody: e.target.value })}
                  className="w-full bg-[#101114] border border-[#F3F3F3]/15 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block font-tactical text-xs uppercase text-[#A0A3A8] mb-1">ABOUT — GAME MODES</label>
                <textarea
                  rows={3}
                  value={draft.aboutModesBody}
                  onChange={(e) => setDraft({ ...draft, aboutModesBody: e.target.value })}
                  className="w-full bg-[#101114] border border-[#F3F3F3]/15 px-3 py-2 text-sm"
                />
              </div>
            </div>
          </form>
        )}
      </div>
    </div>
  );
};
