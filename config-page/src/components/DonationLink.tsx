import React, { useEffect, useRef, useState } from 'react';
import { Modal, ModalOverlay, Dialog, Button, Heading } from 'react-aria-components';
import { useConfig } from '../context/PebbleConfigContext';
import { copyToClipboard } from '../utils/clipboard';
import { Icon, ICONS } from './Icon';

const DONATION_URL = 'https://ko-fi.com/freakified';
const DONATION_DISPLAY_URL = 'ko-fi.com/freakified';

export const DonationLink: React.FC = () => {
  const { donationDismissed, dismissDonation } = useConfig();
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [copyStatus, setCopyStatus] = useState<'idle' | 'copied' | 'failed'>('idle');
  const copyResetTimerRef = useRef<number | null>(null);
  const urlInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    return () => {
      if (copyResetTimerRef.current !== null) {
        window.clearTimeout(copyResetTimerRef.current);
      }
    };
  }, []);

  const handleOpenChange = (open: boolean) => {
    setIsModalOpen(open);
    if (!open) {
      setCopyStatus('idle');
      if (copyResetTimerRef.current !== null) {
        window.clearTimeout(copyResetTimerRef.current);
        copyResetTimerRef.current = null;
      }
    }
  };

  const handleCopy = async () => {
    const ok = await copyToClipboard(DONATION_URL, urlInputRef.current?.parentElement);
    setCopyStatus(ok ? 'copied' : 'failed');
    if (!ok && urlInputRef.current) {
      urlInputRef.current.focus();
      urlInputRef.current.select();
    }
    if (copyResetTimerRef.current !== null) {
      window.clearTimeout(copyResetTimerRef.current);
    }
    if (ok) {
      copyResetTimerRef.current = window.setTimeout(() => {
        setCopyStatus('idle');
        copyResetTimerRef.current = null;
      }, 2500);
    }
  };

  if (donationDismissed) {
    return null;
  }

  return (
    <>
      <aside className="halite-donation" aria-labelledby="halite-donation-title">
        <div className="halite-donation-copy">
          <h2 id="halite-donation-title">Created by Freakified</h2>
          <p>Enjoying Halcyon? Please consider supporting its development!</p>
        </div>
        <div className="halite-donation-actions">
          <button
            className="halite-donation-button"
            type="button"
            onClick={() => setIsModalOpen(true)}
          >
            Donate
          </button>
          <button className="halite-donation-dismiss" type="button" onClick={dismissDonation}>
            Never show again
          </button>
        </div>
      </aside>

      <ModalOverlay
        isOpen={isModalOpen}
        onOpenChange={handleOpenChange}
        className="halite-color-modal-overlay"
        isDismissable
      >
        <Modal className="halite-color-modal">
          <Dialog className="halite-color-dialog">
            {({ close }) => (
              <>
                <div className="halite-color-modal-header">
                  <Heading slot="title">Support Halcyon</Heading>
                  <Button className="halite-color-modal-close" onPress={close} aria-label="Close">
                    ×
                  </Button>
                </div>
                <div className="halite-import-content">
                  <p className="halite-donation-modal-text">
                    Thank you for considering donating! Config pages can no longer directly open links, so please copy the link below and
                    open it in your favorite browser:
                  </p>
                  <div className="halite-donation-url-row">
                    <input
                      ref={urlInputRef}
                      className="halite-donation-url-input"
                      type="text"
                      readOnly
                      value={DONATION_DISPLAY_URL}
                      aria-label="Donation URL"
                      onFocus={(e) => e.currentTarget.select()}
                      onClick={(e) => e.currentTarget.select()}
                    />
                    <Button
                      className="halite-donation-button halite-donation-copy-button"
                      onPress={handleCopy}
                      aria-label="Copy donation link"
                    >
                      <Icon path={ICONS.SHARE} />
                      {copyStatus === 'copied' ? 'Copied!' : 'Copy'}
                    </Button>
                  </div>
                  {copyStatus === 'failed' && (
                    <p className="halite-donation-modal-hint">
                      Couldn&apos;t copy automatically — select the URL above to copy it.
                    </p>
                  )}
                  <div className="halite-donation-modal-actions">
                    <Button
                      className="halite-custom-action-btn halite-donation-done-button"
                      onPress={close}
                    >
                      Done
                    </Button>
                  </div>
                </div>
              </>
            )}
          </Dialog>
        </Modal>
      </ModalOverlay>
    </>
  );
};
