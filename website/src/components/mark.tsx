/** Pi's logo between vibration bars, as in assets/logo.svg. Change `rattle` to play the shake again. */
export function Mark({ rattle = 0 }: { rattle?: number }) {
  return (
    <svg className="mark" viewBox="-270 -60 1100 680" aria-hidden="true">
      <g key={rattle} className={rattle > 0 ? "rattle" : undefined}>
        <path className="bar left" d="M-150 110h60v340h-60zM-260 190h60v180h-60z" />
        <path className="bar right" d="M650 110h60v340h-60zM760 190h60v180h-60z" />
        <g className="pi">
          <path fill="var(--coral)" d="M420 280H280V140H0V0H420V280Z" />
          <path fill="var(--cream)" d="M560 560H420V280H560V560Z" />
          <path fill="var(--cerulean)" d="M140 560H0V140H140V280H280V420H140V560Z" />
        </g>
      </g>
    </svg>
  );
}
