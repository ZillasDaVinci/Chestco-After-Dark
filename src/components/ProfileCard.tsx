import React, { useEffect, useRef, useState } from 'react';
import {
  Bell,
  BellOff,
  Camera,
  Check,
  Edit3,
  Loader2,
  LogIn,
  LogOut,
  Mail,
  Phone,
  ShieldCheck,
  Trash2,
  X,
} from 'lucide-react';
import { User } from 'firebase/auth';
import { UserProfileData } from '../types';
import { ARCHIVE_CONSTANTS } from '../data/archiveMedia';
import { PWAInstallButton } from './PWAControls';
import { CONTACT_EMAIL_REGEX, CONTACT_PHONE_REGEX } from '../lib/pushNotifications';

interface ProfileCardProps {
  user: User | null;
  isAdmin: boolean;
  profile: UserProfileData;
  onSaveProfile: (next: UserProfileData) => Promise<void>;
  onSignIn: () => void;
  onSignOut: () => void;
  authError?: string;
  authLoading?: boolean;
}

const USERNAME_REGEX = /^[a-zA-Z0-9_.-]{2,32}$/;
const MAX_RAW_FILE_BYTES = 10 * 1024 * 1024; // 10MB raw file cap before resizing
const MAX_AVATAR_DATA_URL_LEN = 39000; // Strictly under 40,000-char Firestore rule cap

/**
 * Resizes and center-crops an uploaded photo to a crisp 160x160 square JPEG data URL
 * so profile images load instantaneously and fit comfortably inside Firestore limits.
 */
function compressAvatarFile(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    if (!file.type.startsWith('image/')) {
      reject(new Error('Please choose an image file (JPG, PNG, or WebP).'));
      return;
    }
    if (file.size > MAX_RAW_FILE_BYTES) {
      reject(new Error('Image is too large. Please choose a photo under 10 MB.'));
      return;
    }

    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read the selected image.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Invalid image file.'));
      img.onload = () => {
        const size = 160;
        const canvas = document.createElement('canvas');
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Browser image processing is unavailable.'));
          return;
        }

        // Center-crop square from source image
        const minSide = Math.min(img.naturalWidth || img.width, img.naturalHeight || img.height);
        const sx = Math.max(0, ((img.naturalWidth || img.width) - minSide) / 2);
        const sy = Math.max(0, ((img.naturalHeight || img.height) - minSide) / 2);
        ctx.fillStyle = '#08090B';
        ctx.fillRect(0, 0, size, size);
        ctx.drawImage(img, sx, sy, minSide, minSide, 0, 0, size, size);

        // Step down JPEG quality only if needed to satisfy strict size cap
        const qualities = [0.8, 0.68, 0.56, 0.44];
        for (const q of qualities) {
          const out = canvas.toDataURL('image/jpeg', q);
          if (out.length <= MAX_AVATAR_DATA_URL_LEN) {
            resolve(out);
            return;
          }
        }
        // Fallback slightly smaller dimensions if extremely detailed photo
        const small = document.createElement('canvas');
        small.width = 120;
        small.height = 120;
        const sctx = small.getContext('2d');
        if (sctx) {
          sctx.fillStyle = '#08090B';
          sctx.fillRect(0, 0, 120, 120);
          sctx.drawImage(canvas, 0, 0, 120, 120);
          const outSmall = small.toDataURL('image/jpeg', 0.62);
          if (outSmall.length <= MAX_AVATAR_DATA_URL_LEN) {
            resolve(outSmall);
            return;
          }
        }
        reject(new Error('Could not compress this image small enough. Try a simpler photo.'));
      };
      img.src = String(reader.result || '');
    };
    reader.readAsDataURL(file);
  });
}

export const ProfileCard: React.FC<ProfileCardProps> = ({
  user,
  isAdmin,
  profile,
  onSaveProfile,
  onSignIn,
  onSignOut,
  authError,
  authLoading = false,
}) => {
  const [editing, setEditing] = useState(false);
  const [usernameInput, setUsernameInput] = useState(profile.username || '');
  const [displayNameInput, setDisplayNameInput] = useState(
    profile.displayName || user?.displayName || ''
  );
  const [avatarDraft, setAvatarDraft] = useState(profile.avatarUrl || '');
  const [contactEmailInput, setContactEmailInput] = useState(profile.contactEmail || '');
  const [phoneNumberInput, setPhoneNumberInput] = useState(profile.phoneNumber || '');
  const [enrolledInput, setEnrolledInput] = useState(Boolean(profile.notificationsEnrolled));
  const [processingPhoto, setProcessingPhoto] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [savedBanner, setSavedBanner] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!editing) {
      setUsernameInput(profile.username || '');
      setDisplayNameInput(profile.displayName || user?.displayName || '');
      setAvatarDraft(profile.avatarUrl || '');
      setContactEmailInput(profile.contactEmail || '');
      setPhoneNumberInput(profile.phoneNumber || '');
      setEnrolledInput(Boolean(profile.notificationsEnrolled));
    }
  }, [
    editing,
    profile.avatarUrl,
    profile.contactEmail,
    profile.displayName,
    profile.notificationsEnrolled,
    profile.phoneNumber,
    profile.username,
    user?.displayName,
  ]);

  const effectiveAvatar =
    (editing ? avatarDraft : profile.avatarUrl) ||
    user?.photoURL ||
    ARCHIVE_CONSTANTS.logoPath;

  const effectiveDisplayName =
    profile.displayName ||
    user?.displayName ||
    (profile.username ? profile.username : 'Guest Archive Reader');

  const handlePhotoSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setError('');
    setProcessingPhoto(true);
    try {
      const dataUrl = await compressAvatarFile(file);
      if (editing) {
        setAvatarDraft(dataUrl);
      } else {
        // One-tap avatar upload immediately saves even outside Edit mode
        await onSaveProfile({
          ...profile,
          displayName: profile.displayName || user?.displayName || 'Researcher',
          avatarUrl: dataUrl,
        });
        setAvatarDraft(dataUrl);
        setSavedBanner(true);
        window.setTimeout(() => setSavedBanner(false), 2400);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to upload profile photo.');
    } finally {
      setProcessingPhoto(false);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    const cleanedUsername = usernameInput.trim().replace(/^@+/, '');
    const cleanedDisplay = displayNameInput.trim().slice(0, 120);
    const cleanedEmail = contactEmailInput.trim().slice(0, 254);
    const cleanedPhone = phoneNumberInput.trim().slice(0, 24);

    if (cleanedUsername && !USERNAME_REGEX.test(cleanedUsername)) {
      setError('Username must be 2–32 characters using only letters, numbers, dots, underscores, or hyphens.');
      return;
    }

    if (cleanedEmail && !CONTACT_EMAIL_REGEX.test(cleanedEmail)) {
      setError('Please enter a valid contact email address or leave it blank.');
      return;
    }

    if (cleanedPhone && !CONTACT_PHONE_REGEX.test(cleanedPhone)) {
      setError('Please enter a valid phone number (7–24 digits/symbols like (610) 555-0199) or leave it blank.');
      return;
    }

    if (enrolledInput && !cleanedEmail && !cleanedPhone) {
      setError('Add a contact email or phone number to enroll in notification contacts, or uncheck enrollment.');
      return;
    }

    setSaving(true);
    try {
      await onSaveProfile({
        username: cleanedUsername,
        displayName: cleanedDisplay || user?.displayName || cleanedUsername || 'Researcher',
        avatarUrl: avatarDraft,
        contactEmail: cleanedEmail,
        phoneNumber: cleanedPhone,
        notificationsEnrolled: enrolledInput,
      });
      setEditing(false);
      setSavedBanner(true);
      window.setTimeout(() => setSavedBanner(false), 2400);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save profile changes.');
    } finally {
      setSaving(false);
    }
  };

  const handleQuickEnrollmentToggle = async () => {
    setError('');
    const currentlyEnrolled = Boolean(profile.notificationsEnrolled);
    if (!currentlyEnrolled) {
      const hasContact = Boolean((profile.contactEmail || '').trim() || (profile.phoneNumber || '').trim());
      if (!hasContact) {
        // Open editor with enrollment pre-checked and account email suggested if available
        if (!contactEmailInput && user?.email) {
          setContactEmailInput(user.email);
        }
        setEnrolledInput(true);
        setEditing(true);
        return;
      }
    }

    setSaving(true);
    try {
      await onSaveProfile({
        ...profile,
        displayName: profile.displayName || user?.displayName || 'Researcher',
        notificationsEnrolled: !currentlyEnrolled,
      });
      setSavedBanner(true);
      window.setTimeout(() => setSavedBanner(false), 2400);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update notification enrollment.');
    } finally {
      setSaving(false);
    }
  };

  const cockpit = isAdmin && Boolean(user?.emailVerified && !user?.isAnonymous);

  return (
    <div
      className={
        cockpit
          ? 'p-5 sm:p-6 bg-gradient-to-br from-[#0D1A24] via-[#091118] to-[#05090E] border border-[#1E3B4D] rounded-sm space-y-5'
          : 'p-5 sm:p-6 bg-[#15171B] border border-[#9B8050]/25 rounded-sm space-y-5'
      }
    >
      {cockpit && (
        <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[#173040] text-[10px] font-mono uppercase tracking-[0.2em]">
          <span className="text-[#34D8F8]">COMMAND PROFILE · DIGITAL FLIGHT DECK</span>
          <span className="text-[#6BFFCA]">CLEARANCE: LEAD ARCHIVIST</span>
        </div>
      )}

      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-5">
        <div className="flex items-center gap-4 min-w-0">
          {/* Interactive Avatar Upload Trigger */}
          <div className="relative shrink-0">
            <img
              src={effectiveAvatar}
              alt={effectiveDisplayName}
              referrerPolicy="no-referrer"
              className={
                cockpit
                  ? 'w-16 h-16 sm:w-20 sm:h-20 rounded-sm border-2 border-[#34D8F8]/70 object-cover bg-[#04080D] shadow-[0_0_20px_rgba(52,216,248,0.18)]'
                  : 'w-16 h-16 sm:w-20 sm:h-20 rounded-full border border-[#9B8050]/50 object-cover bg-[#08090B]'
              }
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              disabled={processingPhoto || saving}
              aria-label="Upload profile picture"
              className={
                cockpit
                  ? 'absolute -bottom-1.5 -right-1.5 w-8 h-8 rounded-[2px] bg-[#0B2230] hover:bg-[#13384E] border border-[#34D8F8] text-[#7CEBFF] flex items-center justify-center cursor-pointer transition-colors disabled:opacity-60'
                  : 'absolute -bottom-1 -right-1 w-8 h-8 rounded-full bg-[#8B0000] hover:bg-[#B32632] border-2 border-[#15171B] text-[#E5E5E5] flex items-center justify-center cursor-pointer transition-colors disabled:opacity-60'
              }
            >
              {processingPhoto ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Camera className="w-3.5 h-3.5" />
              )}
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept="image/png,image/jpeg,image/webp,image/gif"
              onChange={handlePhotoSelected}
              className="hidden"
            />
          </div>

          <div className="min-w-0">
            <h2
              className={
                cockpit
                  ? 'text-2xl sm:text-3xl font-editorial text-[#EAF7FF] truncate'
                  : 'text-2xl sm:text-3xl font-editorial text-[#E5E5E5] truncate'
              }
            >
              {effectiveDisplayName}
            </h2>
            {profile.username && (
              <p
                className={
                  cockpit
                    ? 'text-sm font-mono font-medium text-[#6EE7FF] truncate'
                    : 'text-sm font-medium text-[#D8C7A3] truncate'
                }
              >
                @{profile.username}
              </p>
            )}
            <p
              className={
                cockpit
                  ? 'text-xs font-mono text-[#89B0C7] mt-0.5 leading-snug'
                  : 'text-xs text-[#E5E5E5]/65 mt-0.5 leading-snug'
              }
            >
              {user
                ? `${user.email}${isAdmin && user.emailVerified && !user.isAnonymous ? ' · Lead Investigator · Administrator' : ''}`
                : 'Sign in with Google to sync your profile, collections, and submissions across devices.'}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {!editing && (
            <button
              type="button"
              onClick={() => {
                setError('');
                setEditing(true);
              }}
              className={
                cockpit
                  ? 'min-h-[42px] px-4 py-2 text-xs font-mono uppercase tracking-wider bg-[#04080D] hover:bg-[#34D8F8]/15 border border-[#25546D] text-[#7CEBFF] rounded-[2px] flex items-center gap-1.5 cursor-pointer'
                  : 'min-h-[42px] px-4 py-2 text-xs font-medium bg-[#08090B] hover:bg-[#1D2026] border border-[#9B8050]/40 text-[#D8C7A3] hover:text-[#E5E5E5] rounded-sm flex items-center gap-1.5 cursor-pointer'
              }
            >
              <Edit3 className="w-3.5 h-3.5" />
              Edit Profile
            </button>
          )}
          <PWAInstallButton />
          {user ? (
            <button
              type="button"
              onClick={onSignOut}
              className={
                cockpit
                  ? 'min-h-[42px] px-4 py-2 text-xs font-mono uppercase tracking-wider bg-[#04080D] hover:bg-[#14222D] border border-[#1E3B4D] text-[#DDF6FF] rounded-[2px] flex items-center gap-2 cursor-pointer'
                  : 'min-h-[42px] px-4 py-2 text-xs bg-[#08090B] hover:bg-[#1D2026] border border-white/15 text-[#E5E5E5] rounded-sm flex items-center gap-2 cursor-pointer'
              }
            >
              <LogOut className="w-3.5 h-3.5" /> Sign Out
            </button>
          ) : (
            <button
              type="button"
              onClick={onSignIn}
              disabled={authLoading}
              className="min-h-[42px] px-5 py-2 text-xs font-medium bg-[#8B0000] hover:bg-[#B32632] text-[#E5E5E5] rounded-sm flex items-center gap-2 cursor-pointer disabled:opacity-60"
            >
              {authLoading ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <LogIn className="w-3.5 h-3.5" />
              )}
              {authLoading ? 'Signing In...' : 'Sign In with Google'}
            </button>
          )}
        </div>
      </div>

      {authError && !user && (
        <p className="text-xs text-[#F2A6AC] bg-[#8B0000]/15 border border-[#B32632]/40 rounded-sm px-3 py-2 leading-relaxed">
          {authError}
        </p>
      )}

      {savedBanner && !editing && (
        <div
          className={
            cockpit
              ? 'flex items-center gap-2 text-xs font-mono text-[#6BFFCA] pt-1'
              : 'flex items-center gap-2 text-xs text-[#D8C7A3] pt-1'
          }
        >
          <Check className={cockpit ? 'w-4 h-4 text-[#2EF2A8]' : 'w-4 h-4 text-[#9B8050]'} />
          <span>{user ? 'Profile saved to your account.' : 'Profile saved on this device.'}</span>
        </div>
      )}

      {error && !editing && (
        <p className="text-xs text-[#F2A6AC] pt-1">{error}</p>
      )}

      {/* Contact Information & Strict Opt-In Notification Enrollment Summary */}
      {!editing && (
        <div
          className={
            cockpit
              ? 'pt-4 border-t border-[#173040] flex flex-col sm:flex-row sm:items-center justify-between gap-3'
              : 'pt-4 border-t border-white/10 flex flex-col sm:flex-row sm:items-center justify-between gap-3'
          }
        >
          <div className="space-y-1.5 min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span
                className={
                  cockpit
                    ? 'text-[10px] font-mono uppercase tracking-[0.18em] text-[#6EE7FF]'
                    : 'text-[10px] font-mono uppercase tracking-[0.18em] text-[#D8C7A3]'
                }
              >
                Contact Info &amp; Notification Enrollment
              </span>
              <span
                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-[2px] font-mono text-[10px] uppercase tracking-wider border ${
                  profile.notificationsEnrolled
                    ? 'border-emerald-500/50 bg-emerald-950/40 text-emerald-300'
                    : cockpit
                      ? 'border-[#1E3B4D] bg-[#04080D] text-[#7EA3B8]'
                      : 'border-[#9B8050]/35 bg-[#08090B] text-[#E5E5E5]/60'
                }`}
              >
                {profile.notificationsEnrolled ? (
                  <>
                    <Bell className="w-3 h-3" aria-hidden="true" />
                    Enrolled in Push Contacts
                  </>
                ) : (
                  <>
                    <BellOff className="w-3 h-3" aria-hidden="true" />
                    Not Enrolled · Private
                  </>
                )}
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs">
              <span
                className={
                  cockpit
                    ? 'inline-flex items-center gap-1.5 font-mono text-[#D4ECF7]'
                    : 'inline-flex items-center gap-1.5 text-[#E5E5E5]/80'
                }
              >
                <Mail className="w-3.5 h-3.5 text-[#9B8050] shrink-0" aria-hidden="true" />
                {profile.contactEmail ? profile.contactEmail : 'No contact email added'}
              </span>
              <span
                className={
                  cockpit
                    ? 'inline-flex items-center gap-1.5 font-mono text-[#D4ECF7]'
                    : 'inline-flex items-center gap-1.5 text-[#E5E5E5]/80'
                }
              >
                <Phone className="w-3.5 h-3.5 text-[#9B8050] shrink-0" aria-hidden="true" />
                {profile.phoneNumber ? profile.phoneNumber : 'No phone number added'}
              </span>
            </div>
            <p className={cockpit ? 'text-[11px] font-mono text-[#6E92A8]' : 'text-[11px] text-[#E5E5E5]/50'}>
              {profile.notificationsEnrolled
                ? 'Your saved contact info is enrolled for ChestCo. After Dark Push, Text/SMS, and Email dispatches. Opt out anytime.'
                : 'Your phone number and email remain private and are only shared with the Push Contacts List if you enroll.'}
            </p>
          </div>

          <button
            type="button"
            disabled={saving}
            onClick={() => void handleQuickEnrollmentToggle()}
            className={`min-h-[38px] px-3.5 py-1.5 text-xs font-mono uppercase tracking-wider rounded-[2px] border inline-flex items-center gap-1.5 cursor-pointer shrink-0 transition-colors disabled:opacity-50 ${
              profile.notificationsEnrolled
                ? 'bg-[#08090B] hover:bg-red-950/40 border-red-500/45 text-red-200'
                : cockpit
                  ? 'bg-[#0B2A38] hover:bg-[#103D52] border-[#34D8F8]/75 text-[#EAF7FF]'
                  : 'bg-[#8B0000]/85 hover:bg-[#B32632] border-[#B32632] text-[#E5E5E5]'
            }`}
          >
            {profile.notificationsEnrolled ? (
              <>
                <BellOff className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Opt Out</span>
              </>
            ) : (
              <>
                <Bell className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Enroll in Notifications</span>
              </>
            )}
          </button>
        </div>
      )}

      {/* Expandable Username & Avatar Editor */}
      {editing && (
        <form
          onSubmit={handleSave}
          className={
            cockpit
              ? 'pt-5 border-t border-[#173040] space-y-4'
              : 'pt-5 border-t border-white/10 space-y-4'
          }
        >
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <label className="block space-y-1.5">
              <span className={cockpit ? 'text-xs font-mono text-[#6EE7FF]' : 'text-xs font-medium text-[#D8C7A3]'}>
                Username
              </span>
              <div className="relative">
                <span className={cockpit ? 'absolute left-3 top-1/2 -translate-y-1/2 text-sm font-mono text-[#34D8F8]' : 'absolute left-3 top-1/2 -translate-y-1/2 text-sm text-[#9B8050]'}>
                  @
                </span>
                <input
                  type="text"
                  value={usernameInput}
                  onChange={(e) => setUsernameInput(e.target.value.replace(/\s+/g, ''))}
                  placeholder="chestco_researcher"
                  maxLength={32}
                  autoCapitalize="none"
                  autoCorrect="off"
                  className={
                    cockpit
                      ? 'w-full min-h-[42px] bg-[#04080D] border border-[#1E445A] focus:border-[#34D8F8] rounded-[2px] pl-7 pr-3 font-mono text-sm text-[#EAF7FF] placeholder:text-[#527387] focus:outline-none'
                      : 'w-full min-h-[42px] bg-[#08090B] border border-white/15 focus:border-[#B32632] rounded-sm pl-7 pr-3 text-sm text-[#E5E5E5] placeholder:text-[#E5E5E5]/35 focus:outline-none'
                  }
                />
              </div>
              <span className={cockpit ? 'block text-[11px] font-mono text-[#6E92A8]' : 'block text-[11px] text-[#E5E5E5]/50'}>
                2–32 characters · letters, numbers, . _ -
              </span>
            </label>

            <label className="block space-y-1.5">
              <span className={cockpit ? 'text-xs font-mono text-[#6EE7FF]' : 'text-xs font-medium text-[#D8C7A3]'}>
                Display Name
              </span>
              <input
                type="text"
                value={displayNameInput}
                onChange={(e) => setDisplayNameInput(e.target.value)}
                placeholder="Your name or handle"
                maxLength={120}
                className={
                  cockpit
                    ? 'w-full min-h-[42px] bg-[#04080D] border border-[#1E445A] focus:border-[#34D8F8] rounded-[2px] px-3 font-mono text-sm text-[#EAF7FF] placeholder:text-[#527387] focus:outline-none'
                    : 'w-full min-h-[42px] bg-[#08090B] border border-white/15 focus:border-[#B32632] rounded-sm px-3 text-sm text-[#E5E5E5] placeholder:text-[#E5E5E5]/35 focus:outline-none'
                }
              />
            </label>
          </div>

          {/* Contact Information (Private unless explicitly enrolled below) */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <label className="block space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <span className={cockpit ? 'text-xs font-mono text-[#6EE7FF]' : 'text-xs font-medium text-[#D8C7A3]'}>
                  Contact Email
                </span>
                {user?.email && contactEmailInput !== user.email && (
                  <button
                    type="button"
                    onClick={() => setContactEmailInput(user.email || '')}
                    className={
                      cockpit
                        ? 'text-[10px] font-mono text-[#34D8F8] hover:underline cursor-pointer'
                        : 'text-[10px] font-mono text-[#D8C7A3] hover:underline cursor-pointer'
                    }
                  >
                    Use account email
                  </button>
                )}
              </div>
              <input
                type="email"
                value={contactEmailInput}
                onChange={(e) => setContactEmailInput(e.target.value)}
                placeholder={user?.email || 'you@example.com'}
                maxLength={254}
                autoComplete="email"
                className={
                  cockpit
                    ? 'w-full min-h-[42px] bg-[#04080D] border border-[#1E445A] focus:border-[#34D8F8] rounded-[2px] px-3 font-mono text-sm text-[#EAF7FF] placeholder:text-[#527387] focus:outline-none'
                    : 'w-full min-h-[42px] bg-[#08090B] border border-white/15 focus:border-[#B32632] rounded-sm px-3 text-sm text-[#E5E5E5] placeholder:text-[#E5E5E5]/35 focus:outline-none'
                }
              />
            </label>

            <label className="block space-y-1.5">
              <span className={cockpit ? 'text-xs font-mono text-[#6EE7FF]' : 'text-xs font-medium text-[#D8C7A3]'}>
                Phone Number (Text / SMS)
              </span>
              <input
                type="tel"
                value={phoneNumberInput}
                onChange={(e) => setPhoneNumberInput(e.target.value)}
                placeholder="(610) 555-0199"
                maxLength={24}
                autoComplete="tel"
                className={
                  cockpit
                    ? 'w-full min-h-[42px] bg-[#04080D] border border-[#1E445A] focus:border-[#34D8F8] rounded-[2px] px-3 font-mono text-sm text-[#EAF7FF] placeholder:text-[#527387] focus:outline-none'
                    : 'w-full min-h-[42px] bg-[#08090B] border border-white/15 focus:border-[#B32632] rounded-sm px-3 text-sm text-[#E5E5E5] placeholder:text-[#E5E5E5]/35 focus:outline-none'
                }
              />
              <span className={cockpit ? 'block text-[11px] font-mono text-[#6E92A8]' : 'block text-[11px] text-[#E5E5E5]/50'}>
                Optional · Never shared publicly
              </span>
            </label>
          </div>

          {/* Explicit Strict Opt-In Enrollment Gate */}
          <div
            className={
              cockpit
                ? 'rounded-[2px] border border-[#1E445A] bg-[#04080D] p-3.5 space-y-1.5'
                : 'rounded-sm border border-[#9B8050]/35 bg-[#08090B] p-3.5 space-y-1.5'
            }
          >
            <label className="flex items-start gap-2.5 cursor-pointer">
              <input
                type="checkbox"
                checked={enrolledInput}
                onChange={(e) => setEnrolledInput(e.target.checked)}
                className="mt-0.5 w-4 h-4 accent-[#B32632]"
              />
              <span className="space-y-1">
                <span className={cockpit ? 'block text-xs font-mono font-semibold text-[#EAF7FF]' : 'block text-xs font-semibold text-[#E5E5E5]'}>
                  Enroll in Push, Text/SMS &amp; Email Notifications
                </span>
                <span className={cockpit ? 'block text-[11px] font-mono text-[#89B0C7] leading-relaxed' : 'block text-[11px] text-[#E5E5E5]/65 leading-relaxed'}>
                  <ShieldCheck className="w-3.5 h-3.5 inline mr-1 text-emerald-400 align-text-bottom" aria-hidden="true" />
                  Strict Opt-In Only: Your contact email and phone number are ONLY pulled into the ChestCo. After Dark Push Contacts List when this box is checked. Unchecking immediately removes your contact info from the list.
                </span>
              </span>
            </label>
          </div>

          <div className="flex flex-wrap items-center gap-3 pt-1">
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              disabled={processingPhoto}
              className={
                cockpit
                  ? 'min-h-[40px] px-3.5 text-xs font-mono bg-[#04080D] hover:bg-[#34D8F8]/15 border border-[#25546D] text-[#7CEBFF] rounded-[2px] inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50'
                  : 'min-h-[40px] px-3.5 text-xs font-medium bg-[#08090B] hover:bg-[#1D2026] border border-[#9B8050]/40 text-[#D8C7A3] rounded-sm inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50'
              }
            >
              {processingPhoto ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Camera className="w-3.5 h-3.5" />
              )}
              {avatarDraft ? 'Change Photo' : 'Upload Photo'}
            </button>

            {avatarDraft && (
              <button
                type="button"
                onClick={() => setAvatarDraft('')}
                className="min-h-[40px] px-3 text-xs text-[#E5E5E5]/65 hover:text-[#E5E5E5] inline-flex items-center gap-1 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Remove Photo
              </button>
            )}

            <span className={cockpit ? 'text-[11px] font-mono text-[#6E92A8]' : 'text-[11px] text-[#E5E5E5]/45'}>
              {user
                ? 'Synced securely to your account.'
                : 'Stored on this device until you sign in.'}
            </span>
          </div>

          {error && (
            <p className="text-xs text-[#F2A6AC] bg-[#8B0000]/15 border border-[#B32632]/40 rounded-sm px-3 py-2">
              {error}
            </p>
          )}

          <div className="flex flex-wrap items-center gap-2 pt-2">
            <button
              type="submit"
              disabled={saving || processingPhoto}
              className={
                cockpit
                  ? 'min-h-[42px] px-5 text-xs font-mono uppercase tracking-wider bg-[#0B2A38] hover:bg-[#103D52] border border-[#34D8F8] text-[#EAF7FF] rounded-[2px] inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50'
                  : 'min-h-[42px] px-5 text-xs font-medium bg-[#8B0000] hover:bg-[#B32632] text-[#E5E5E5] rounded-sm inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50'
              }
            >
              {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />}
              {saving ? 'Saving...' : 'Save Profile'}
            </button>
            <button
              type="button"
              onClick={() => {
                setEditing(false);
                setError('');
                setUsernameInput(profile.username || '');
                setDisplayNameInput(profile.displayName || user?.displayName || '');
                setAvatarDraft(profile.avatarUrl || '');
                setContactEmailInput(profile.contactEmail || '');
                setPhoneNumberInput(profile.phoneNumber || '');
                setEnrolledInput(Boolean(profile.notificationsEnrolled));
              }}
              className={
                cockpit
                  ? 'min-h-[42px] px-4 text-xs font-mono text-[#89B0C7] hover:text-[#EAF7FF] bg-[#04080D] border border-[#1E3B4D] rounded-[2px] inline-flex items-center gap-1.5 cursor-pointer'
                  : 'min-h-[42px] px-4 text-xs text-[#D8C7A3] hover:text-[#E5E5E5] bg-[#08090B] border border-white/15 rounded-sm inline-flex items-center gap-1.5 cursor-pointer'
              }
            >
              <X className="w-3.5 h-3.5" />
              Cancel
            </button>
          </div>
        </form>
      )}
    </div>
  );
};
