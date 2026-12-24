import { ASSISTANCE_EXAMPLE, passageWindow } from '@/lib/assistance-example';

/**
 * Le brief rempli de l'exemple du guide « assistance » : calculé depuis
 * `lib/assistance-example.ts`, jamais recopié à la main.
 */
export function AssistanceBrief() {
  const { place, arrival, access, bring, takeBack } = ASSISTANCE_EXAMPLE;
  const window = passageWindow();

  return (
    <figure className="lp-mock">
      <div className="lp-mock-bar">
        <span className="pk-label">Rendez-vous 1</span>
        <span className="lp-mock-bar-value">{place}</span>
      </div>
      <dl className="lp-mock-body pp-facts pp-facts-stack">
        <div className="lp-kv">
          <dt>Mon passage prévu</dt>
          <dd className="pp-facts-text">
            {arrival}, entre {window.earliest} et {window.latest}
          </dd>
        </div>
        <div className="lp-kv">
          <dt>Sois au parking à</dt>
          <dd className="pp-facts-text">{window.beThereBy}</dd>
        </div>
        <div className="lp-kv">
          <dt>Accès</dt>
          <dd className="pp-facts-text">{access}</dd>
        </div>
        <div className="lp-kv">
          <dt>À m’apporter</dt>
          <dd className="pp-facts-text">{bring.join(' · ')}</dd>
        </div>
        <div className="lp-kv">
          <dt>À reprendre</dt>
          <dd className="pp-facts-text">{takeBack}</dd>
        </div>
      </dl>
      <figcaption className="lp-mock-caption">
        Exemple : course fictive, départ {ASSISTANCE_EXAMPLE.start}.
      </figcaption>
    </figure>
  );
}
