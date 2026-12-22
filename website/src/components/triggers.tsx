import triggers from "../../../assets/triggers.svg?url";

export const Triggers = () => (
  <img
    src={triggers}
    width={1200}
    height={600}
    alt="Left: you type /shake while the agent is idle. Right: with auto on, a shake runs when the context crosses Pi's compaction threshold. In both, old tool results become short pointers."
  />
);
