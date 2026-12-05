import React, {useEffect, useRef, useState} from 'react';
import {db} from './backend';
import './tradeFeedback.css';

const ratings = ['Positive', 'Neutral', 'Negative'];
const symbols = {'Positive': '+', 'Neutral': '·', 'Negative': '−'};
const receiptFields = 'id,sender,recipient,terms,confirmed,created_at,desk_offer_id,offer:desk_offers!trade_receipts_desk_offer_id_fkey(maker_copy,buddy_copy)';
const memberFields = 'receipt_id,rating,note,created_at,author:profiles!trade_feedback_reviewer_fkey(username)';
const pair = (me, peer) => `and(sender.eq.${me},recipient.eq.${peer}),and(sender.eq.${peer},recipient.eq.${me})`;

export function Scores({member, revision = 0}) {
  const [score, setScore] = useState(null);
  useEffect(() => {
    let active = true;
    setScore(null);
    db.rpc('collector_scores', {who: member}).then(({data}) => { if (active) setScore(data); });
    return () => { active = false; };
  }, [member, revision]);
  return score && <p className="text-xs">{score.points} Mixtape Points · Trade feedback: {ratings.map(r => score[r] + ' ' + r.toLowerCase()).join(' / ')}</p>;
}

function RatingBadge({rating}) {
  return <span className="tf-badge" data-rating={rating}>[{symbols[rating]}] {rating}</span>;
}

function ReviewEntry({rating, note, author, date, children}) {
  return <article className="tf-inset tf-entry">
    <header><RatingBadge rating={rating}/><strong>{author ? '@' + author : 'Spindle member'}</strong>
      {date && <time dateTime={date}>{new Date(date).toLocaleDateString()}</time>}</header>
    {note && <p>{note}</p>}
    {children}
  </article>;
}

export function ProfileFeedback({member, revision = 0}) {
  const [state, setState] = useState(null);
  useEffect(() => {
    let active = true;
    setState(null);
    db.from('trade_feedback').select(memberFields).eq('subject', member)
      .order('created_at', {ascending: false, nullsFirst: false}).order('receipt_id').limit(10)
      .then(({data, error}) => { if (active) setState({data, error}); });
    return () => { active = false; };
  }, [member, revision]);
  return <section className="tf-log" aria-label="Recent trade feedback">
    <h4>Recent trade feedback</h4>
    {state === null ? <p>Loading feedback…</p> : state.error ? <p>Feedback is unavailable.</p> :
      state.data.length ? state.data.map(review => <ReviewEntry key={review.receipt_id}
        rating={review.rating} note={review.note} date={review.created_at} author={review.author?.username}/>) :
        <p>No trade feedback yet.</p>}
  </section>;
}

function label(copy) { return [copy.artist, copy.title].filter(Boolean).join(' · '); }

function Inspector({copy}) {
  const [open, setOpen] = useState(false);
  const [part, setPart] = useState('');
  const [turn, setTurn] = useState(0);
  const jewel = !copy.format || /^cd\b/i.test(copy.format);
  const artwork = typeof copy.cover === 'string' && /^https:\/\//i.test(copy.cover);
  return <section className="tf-inspection" aria-label={label(copy)}>
    <figure className="tf-figure">
      {!jewel ? <div className="tf-inset tf-nondisc">{copy.format}</div> : !open ?
        <button type="button" className="tf-case tf-closed" onClick={() => setOpen(true)} aria-label="Open jewel case">
          {artwork ? <img src={copy.cover} alt="" loading="lazy" referrerPolicy="no-referrer"/> :
            <span className="tf-sleeve"><small>{copy.artist}</small><b>{copy.title}</b><small>COMPACT DISC</small></span>}
        </button> :
        <div className="tf-case tf-open">
          <button type="button" className="tf-lid" aria-label="Inspect booklet clips" aria-pressed={part === 'clips'} onClick={() => setPart('clips')}>
            <i/><i/><i/><i/><span>Booklet clips</span>
          </button>
          <button type="button" className="tf-tray" aria-label="Inspect disc" aria-pressed={part === 'disc'} onClick={() => { setPart('disc'); setTurn(n => n + 1); }}>
            <i style={{transform: `rotate(${turn * 215}deg)`}}/><span>Disc</span>
          </button>
        </div>}
      {jewel && open && <button type="button" className="bevel-btn tf-button" onClick={() => {setOpen(false);setPart('');}}>Close case</button>}
    </figure>
    <div className="tf-inset tf-condition">
      <h4>{label(copy)}</h4>
      {copy.pressing && <p className="tf-pressing">{copy.pressing}</p>}
      <strong>Promised condition{copy.condition ? ': ' + copy.condition : ''}</strong>
      <p>{copy.notes || 'No copy notes were recorded.'}</p>
      {jewel && <p className="tf-readout" aria-live="polite">
        {part === 'clips' ? 'Booklet check: compare the insert and clips on your actual copy with the seller’s notes.' :
          part === 'disc' ? 'Disc check: compare the actual disc’s surface and playback with the seller’s notes.' :
          'Use the case as an inspection guide for the copy you received.'}
      </p>}
    </div>
  </section>;
}

function ReviewComposer({receipt, me, author, peer, onPost}) {
  const [rating, setRating] = useState('');
  const [note, setNote] = useState('');
  const [preview, setPreview] = useState(false);
  const [sending, setSending] = useState(false);
  const [issue, setIssue] = useState('');
  const lock = useRef(false);
  const focus = useRef(null);
  const received = receipt.sender === me ? receipt.offer?.buddy_copy : receipt.offer?.maker_copy;
  const copies = received ? [received, ...(received.extras || [])] : [];
  function changeView(next) {
    setPreview(next);
    setIssue('');
    requestAnimationFrame(() => focus.current?.focus());
  }
  async function post() {
    if (!rating || lock.current) return;
    lock.current = true;
    setSending(true);
    setIssue('');
    try { await onPost({receipt_id: receipt.id, subject: peer.id, rating, note: note.trim()}); }
    catch (error) { setIssue(error.message || 'Feedback could not be posted. Try again.'); }
    finally { lock.current = false; setSending(false); }
  }
  return <section className="tf-window" aria-label="Trade Feedback">
    <header className="aim-header-bar tf-title">💿 SPINDLE · Trade Feedback for @{peer.username}</header>
    <div className="tf-body">
      <p className="tf-receipt-status">✓ Confirmed trade · {new Date(receipt.created_at).toLocaleDateString()}</p>
      {copies.length ? copies.map((copy, i) => <Inspector key={copy.id || i} copy={copy}/>) :
        <p className="tf-inset tf-condition">No copy condition was linked to this receipt. Review the items listed on the receipt against what you received.</p>}
      {preview ? <section className="tf-inset tf-review">
        <h4 tabIndex={-1} ref={focus}>Preview for @{peer.username}’s profile</h4>
        <ReviewEntry author={author} date={new Date().toISOString()} rating={rating} note={note.trim()}>
          <small>✓ Confirmed trade</small>
        </ReviewEntry>
        <div className="tf-actions">
          <button type="button" className="bevel-btn tf-button" onClick={() => changeView(false)} disabled={sending}>Edit</button>
          <button type="button" className="bevel-btn tf-button tf-post" onClick={post} disabled={sending}>{sending ? 'Posting…' : 'Post feedback'}</button>
        </div>
      </section> : <form className="tf-inset tf-review" onSubmit={e => { e.preventDefault(); if (rating) changeView(true); }}>
        <h4 tabIndex={-1} ref={focus}>Was the copy as described?</h4>
        <fieldset className="tf-ratings">
          <legend className="sr-only">Rating</legend>
          {ratings.map(r => <label key={r}><input type="radio" name={'rating-' + receipt.id} checked={rating === r} onChange={() => setRating(r)}/>
            <RatingBadge rating={r}/></label>)}
        </fieldset>
        <label className="tf-note">Review note (optional)
          <textarea value={note} onChange={e => setNote(e.target.value)} maxLength={280} rows={3}/></label>
        <div className="tf-note-meta"><span>Signed with your screen name and visible to signed-in members. Keep addresses and other private details out.</span><span>{note.length}/280</span></div>
        <div className="tf-actions"><button className="bevel-btn tf-button" disabled={!rating}>Preview feedback</button></div>
      </form>}
      {issue && <p role="alert">{issue}</p>}
    </div>
  </section>;
}

export default function TradeFeedback({me, peer, requestedOffer}) {
  const [terms, setTerms] = useState('');
  const [rows, setRows] = useState(null);
  const [given, setGiven] = useState({});
  const [author, setAuthor] = useState('');
  const [revision, reload] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [expanded, setExpanded] = useState(null);
  const [notice, setNotice] = useState('');
  const [linkedReceipt, setLinkedReceipt] = useState(undefined);
  const openedOffer = useRef(null);
  const linkedTarget = useRef(null);
  useEffect(() => {
    let active = true, version = 0;
    async function refresh() {
      const request = ++version;
      const scoped = () => db.from('trade_receipts').select(receiptFields).or(pair(me, peer.id));
      const [receipts, linked] = await Promise.all([
        scoped().order('created_at', {ascending: false}),
        requestedOffer ? scoped().eq('desk_offer_id', requestedOffer).eq('confirmed', true).maybeSingle() : null
      ]);
      if (!active || request !== version) return;
      if (receipts.error || linked?.error) { setError('Could not load trade receipts.'); return; }
      const rows = linked?.data && !receipts.data.some(row => row.id === linked.data.id)
        ? [linked.data, ...receipts.data] : receipts.data;
      const reviews = rows.length ? await db.from('trade_feedback').select('receipt_id,rating,note')
        .eq('reviewer', me).in('receipt_id', rows.map(t => t.id)) : {data: []};
      if (!active || request !== version) return;
      if (reviews.error) { setError('Could not load your trade feedback.'); return; }
      setRows(rows);
      setLinkedReceipt(linked?.data ?? null);
      setGiven(Object.fromEntries(reviews.data.map(review => [review.receipt_id, review])));
      setError('');
    }
    refresh();
    const timer = setInterval(refresh, 8000);
    return () => {active = false; clearInterval(timer);};
  }, [me, peer.id, revision, requestedOffer]);
  useEffect(() => {
    if (!requestedOffer || linkedReceipt === undefined || openedOffer.current === requestedOffer) return;
    if (linkedReceipt && linkedReceipt.desk_offer_id !== requestedOffer) return;
    openedOffer.current = requestedOffer;
    if (linkedReceipt && !given[linkedReceipt.id]) setExpanded(linkedReceipt.id);
    const frame = requestAnimationFrame(() => {
      linkedTarget.current?.scrollIntoView({block: 'start'});
      linkedTarget.current?.focus({preventScroll: true});
    });
    return () => cancelAnimationFrame(frame);
  }, [requestedOffer, linkedReceipt, given]);
  useEffect(() => {
    let active = true;
    db.from('profiles').select('username').eq('id', me).single().then(({data}) => { if (active) setAuthor(data?.username || ''); });
    return () => { active = false; };
  }, [me]);
  async function act(query) {
    setBusy(true);
    setError('');
    try {
      const result = await query;
      if (result.error) throw result.error;
      reload(n => n + 1);
      return true;
    } catch (error) {setError(error.message);return false;}
    finally {setBusy(false);}
  }
  async function saveReview(review) {
    const {error} = await db.from('trade_feedback').insert(review);
    if (error && error.code !== '23505') throw error;
    if (!error) setGiven(prev => ({...prev, [review.receipt_id]: review}));
    setExpanded(null);
    setNotice(error ? 'Feedback was already posted for this trade.' : 'Feedback posted.');
    reload(n => n + 1);
  }
  return <details className="tf-panel bevel-in p-2" open={requestedOffer ? true : undefined}>
    <summary>Trade receipts &amp; feedback</summary>
    <Scores member={peer.id} revision={revision}/>
    <form className="tf-record" onSubmit={async e => {
      e.preventDefault();
      if (terms.trim() && await act(db.from('trade_receipts').insert({recipient: peer.id, terms: terms.trim()}))) setTerms('');
    }}>
      <label>Items exchanged <input required maxLength={240} value={terms} onChange={e => setTerms(e.target.value)}/></label>
      <button className="bevel-btn tf-button" disabled={busy || !terms.trim()}>Record completed trade</button>
    </form>
    <p role="status">{notice}</p>
    {requestedOffer && linkedReceipt === undefined && !error && <p role="status">Finding this trade’s receipt…</p>}
    {requestedOffer && linkedReceipt === null && <p tabIndex={-1} ref={linkedTarget}>
      No linked receipt was found for this trade. If it was recorded before this feature, look for the receipt below.
    </p>}
    {rows?.map(receipt => <article className="tf-receipt" key={receipt.id} tabIndex={-1}
      ref={requestedOffer && receipt.desk_offer_id === requestedOffer ? linkedTarget : undefined}>
      <strong>{receipt.terms}</strong> · {receipt.confirmed ? 'Confirmed' :
        receipt.recipient === me ? <button type="button" className="bevel-btn tf-button" disabled={busy}
          onClick={() => act(db.from('trade_receipts').update({confirmed: true}).eq('id', receipt.id))}>Confirm exchange</button> :
          'Awaiting buddy confirmation'}
      {receipt.confirmed && (given[receipt.id] ?
        <p>Your feedback: <RatingBadge rating={given[receipt.id].rating}/></p> :
        <div><button type="button" className="bevel-btn tf-button" aria-expanded={expanded === receipt.id}
          onClick={() => { setExpanded(expanded === receipt.id ? null : receipt.id); setNotice(''); }}>
          {expanded === receipt.id ? 'Close feedback' : 'Leave feedback'}
        </button></div>)}
      {receipt.confirmed && !given[receipt.id] && expanded === receipt.id &&
        <ReviewComposer receipt={receipt} me={me} author={author} peer={peer} onPost={saveReview}/>}
    </article>)}
    {rows?.length === 0 && <p>No trades recorded with @{peer.username} yet.</p>}
    {error && <p role="alert">{error}</p>}
    <ProfileFeedback member={peer.id} revision={revision}/>
  </details>;
}
