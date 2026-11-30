/* eslint-disable react-hooks/exhaustive-deps */
import React, { useEffect, useState } from 'react';
import { X, BookOpen, Copy, Check, FileText, Key } from 'lucide-react';
import './Style.css';
import { useTranslation } from '../hooks/useTranslation';
import { decryptPuzzleFind, parsePuzzleBackup } from '../utils/puzzleBackup';
import { canClaimPuzzle, recipientScript } from '../utils/puzzleTransfer';
import PuzzleBackupDownload from '../components/PuzzleBackupDownload';
import PuzzleTransfer from '../components/PuzzleTransfer';

function History(props) {
    const { t } = useTranslation();
    const [activeTab, setActiveTab] = useState('pages');
    const [history, setHistory] = useState([]);
    const [puzzleFinds, setPuzzleFinds] = useState([]);
    const [openedBackups, setOpenedBackups] = useState([]);
    const [loading, setLoading] = useState(false);
    const [hasMore, setHasMore] = useState(true);
    const [currentOffset, setCurrentOffset] = useState(0);
    const [copied, setCopied] = useState(null);
    const [unlocked, setUnlocked] = useState({});
    const [unlocking, setUnlocking] = useState(null);
    const [unlockError, setUnlockError] = useState(null);
    const [importError, setImportError] = useState(false);
    const LIMIT = 20;

    const copyToClipboard = async (text, id, e) => {
        if (e) e.stopPropagation();
        try {
            await navigator.clipboard.writeText(text);
            setCopied(id);
            setTimeout(() => setCopied(null), 2000);
        } catch (err) {
            console.error('Failed to copy:', err);
        }
    };

    const unlockBackup = async (event, item) => {
        event.preventDefault();
        if (unlocking !== null) return;
        const form = event.currentTarget;
        const passphrase = form.querySelector('input[type=password]').value;
        form.reset();
        setUnlocking(item.pageNumber);
        setUnlockError(null);
        try {
            const secret = await decryptPuzzleFind(item.find, passphrase);
            if (secret.recipient) recipientScript(secret.recipient, item.find.address);
            setUnlocked(previous => ({ ...previous, [item.pageNumber]: secret }));
        } catch {
            setUnlockError(item.pageNumber);
        } finally {
            setUnlocking(null);
        }
    };

    const openBackupFile = async (event) => {
        const [file] = event.currentTarget.files;
        event.currentTarget.value = '';
        if (!file) return;
        setImportError(false);
        try {
            if (file.size > 16000) throw new Error('Puzzle backup is too large');
            const find = parsePuzzleBackup(await file.text());
            setOpenedBackups(previous => [{
                pageNumber: crypto.randomUUID(), timestamp: new Date().toISOString(), find
            }, ...previous]);
        } catch {
            setImportError(true);
        }
    };

    const loadHistory = async (offset = 0) => {
        setLoading(true);
        const savedHistory = await props.getHistoryFromDB(offset, LIMIT);
        if (savedHistory.length < LIMIT) {
            setHasMore(false);
        }
        setHistory(prevHistory => [...prevHistory, ...savedHistory]);
        setCurrentOffset(offset + LIMIT);
        setLoading(false);
    };

    const loadPuzzleFinds = async () => {
        if (props.getPuzzleFinds) {
            const finds = await props.getPuzzleFinds();
            setPuzzleFinds(finds);
        }
    };

    useEffect(() => {
        loadHistory();
        loadPuzzleFinds();
    }, []);

    const handleScroll = (e) => {
        if (activeTab !== 'pages' || !hasMore || loading) return;
        const { scrollTop, scrollHeight, clientHeight } = e.target;
        if (scrollHeight - scrollTop <= clientHeight + 50) {
            loadHistory(currentOffset);
        }
    };

    const showHistoryPosition = (pageNumber) => {
        props.setShowHistory(false);
        props.switchToPage(pageNumber, false);
    };

    const formatDate = (timestamp) => {
        const date = new Date(timestamp);
        return date.toLocaleString('ru-RU', {
            day: '2-digit',
            month: '2-digit',
            year: 'numeric',
            hour: '2-digit',
            minute: '2-digit'
        });
    };

    const formatPageNumber = (pageNumber) => {
        if (typeof pageNumber === 'string' && pageNumber === 'lastPosition') {
            return 'N/A';
        }
        const pageStr = pageNumber.toString();
        if (pageStr.length <= 10) {
            return pageStr;
        }
        const start = pageStr.substring(0, 6);
        const end = pageStr.substring(pageStr.length - 4);
        return `${start}...${end}`;
    };

    // Записи режима «страницы» — без поля find (находки пазлов идут в свой таб)
    const pageItems = history.filter(item => !item.find);
    const allPuzzleFinds = [...openedBackups, ...puzzleFinds];

    const closeHistory = () => {
        if (props.onInitializeAudio) props.onInitializeAudio();
        props.setShowHistory(false);
    };

    return (
        <div className='r-w'>
            <div className='resultsclose' onClick={closeHistory}></div>
            <div className='results' onScroll={handleScroll}>
                <div className="resH">
                    <div className="resHT">
                        <BookOpen size={14} style={{ marginRight: 6, verticalAlign: 'middle' }} />
                        {t('historyTitle')}
                    </div>
                    <div className="resultsC" onClick={closeHistory}>
                        <X size={14} className="closeSvg" />
                    </div>
                </div>

                {/* Табы: Страницы | Пазлы — сплошная плашка под шапкой */}
                <div className="history-tabs">
                    <button
                        type="button"
                        className={`history-tab ${activeTab === 'pages' ? 'active' : ''}`}
                        onClick={() => setActiveTab('pages')}
                    >
                        <FileText size={12} /> {t('historyTabPages')}
                    </button>
                    <button
                        type="button"
                        className={`history-tab ${activeTab === 'puzzles' ? 'active' : ''}`}
                        onClick={() => setActiveTab('puzzles')}
                    >
                        <Key size={12} /> {t('historyTabPuzzles')}{allPuzzleFinds.length > 0 ? ` (${allPuzzleFinds.length})` : ''}
                    </button>
                </div>

                <div className="resData">
                    {activeTab === 'pages' ? (
                        <>
                            {pageItems.length === 0 && !loading && (
                                <div className="emptyHistoryText">
                                    {t('historyEmpty')}
                                    <br />
                                    <span style={{ fontSize: '11px', opacity: 0.7 }}>
                                        {t('historyEmptySubtext')}
                                    </span>
                                </div>
                            )}
                            {pageItems.map((item, index) => (
                                <div key={index} className="historyItem" onClick={() => {
                                    if (props.onInitializeAudio) props.onInitializeAudio();
                                    showHistoryPosition(item.pageNumber);
                                }}>
                                    <div className="historyItemDate">
                                        {formatDate(item.timestamp)}
                                    </div>
                                    <div className="historyItemPage">
                                        {t('page')}: {formatPageNumber(item.pageNumber)}
                                    </div>
                                </div>
                            ))}
                            {loading && (
                                <div className="loadingText">{t('historyLoading')}</div>
                            )}
                            {!hasMore && pageItems.length > 0 && (
                                <div className="endText">{t('historyEnd')}</div>
                            )}
                        </>
                    ) : (
                        <>
                            <label className="puzzle-backup-controls">
                                Open encrypted backup
                                <input type="file" accept=".json,application/json" onChange={openBackupFile} />
                            </label>
                            {importError && <small role="alert">Could not open this encrypted puzzle backup.</small>}
                            {allPuzzleFinds.length === 0 && (
                                <div className="emptyHistoryText">
                                    {t('historyPuzzlesEmpty')}
                                </div>
                            )}
                            {allPuzzleFinds.map((item, index) => {
                                const secret = item.find.backup ? unlocked[item.pageNumber] : item.find;
                                return (
                                    <div key={item.pageNumber} className="historyFindCard">
                                        <div className="historyFindTop">
                                            <span className="historyFindName">
                                                <Key size={12} /> {item.find.puzzleName || t('privateKey')}
                                            </span>
                                            <span className="historyItemDate">{formatDate(item.timestamp)}</span>
                                        </div>
                                        <div className="historyFindAddr">{item.find.address}</div>
                                        {!item.find.backup && <small>{t('puzzleBackupLegacy')}</small>}
                                        {item.find.backup && <PuzzleBackupDownload find={item.find} />}
                                        {item.find.backup && !secret && (
                                            <form className="puzzle-backup-controls" autoComplete="off"
                                                onSubmit={(event) => unlockBackup(event, item)}>
                                                <label>
                                                    {t('puzzleBackupPassphrase')}
                                                    <input type="password" required autoComplete="off" />
                                                </label>
                                                <button type="submit" className="puzzle-segmented-btn active" disabled={unlocking !== null}>
                                                    {t('puzzleBackupUnlock')}
                                                </button>
                                                {unlockError === item.pageNumber && (
                                                    <small role="alert">{t('puzzleBackupUnlockFailed')}</small>
                                                )}
                                            </form>
                                        )}
                                        {[['WIF', secret?.wif], ['HEX', secret?.hex]].map(([label, value]) => {
                                            if (!value) return null;
                                            const copyId = `${index}-${label}`;
                                            return (
                                                <div key={label} className="historyFindRow">
                                                    <span className="historyFindRowLabel">{label}</span>
                                                    <span className="historyFindRowVal">{value}</span>
                                                    <button
                                                        type="button"
                                                        className={`historyCopyBtn${copied === copyId ? ' copied' : ''}`}
                                                        onClick={(event) => copyToClipboard(value, copyId, event)}
                                                        title={`Copy ${label}`}
                                                    >
                                                        {copied === copyId ? <Check size={12} /> : <Copy size={12} />}
                                                    </button>
                                                </div>
                                            );
                                        })}
                                        {item.find.backup && secret?.recipient && canClaimPuzzle(item.find.address) && (
                                            <PuzzleTransfer source={item.find.address} recipient={secret.recipient} wif={secret.wif} />
                                        )}
                                    </div>
                                );
                            })}
                        </>
                    )}
                </div>
            </div>
        </div>
    );
}

export default History;
