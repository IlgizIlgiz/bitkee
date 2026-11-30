import React from 'react';
import { serializePuzzleBackup } from '../utils/puzzleBackup';

export default function PuzzleBackupDownload({ find }) {
  const download = () => {
    const blob = new Blob([serializePuzzleBackup(find)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'bitkeys-puzzle-backup.json';
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  return <button type="button" className="puzzle-segmented-btn" onClick={download}>Download encrypted backup</button>;
}
