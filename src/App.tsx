import { useRef } from "react";
import SysPanel from "./components/SysPanel";
import TaskPanel from "./components/TaskPanel";
import LogPanel from "./components/LogPanel";
import AgentPanel from "./components/AgentPanel";
import { closeWindow, minimizeWindow, dragWindow } from "./hooks/useTauri";
import styles from "./App.module.css";

export default function App() {
  return (
    <div className={styles.shell}>
      {/* title bar — drag region */}
      <div className={styles.titleBar} onMouseDown={() => dragWindow()}>
        <span className={styles.title}>dashgod</span>
        <div className={styles.winBtns}>
          <button onClick={minimizeWindow} className={styles.winBtn}>–</button>
          <button onClick={closeWindow}    className={styles.winBtn} style={{color:"var(--red)"}}>×</button>
        </div>
      </div>

      {/* layout C — left narrow stack + right wide agent */}
      <div className={styles.layout}>

        {/* left column: three stacked panels */}
        <div className={styles.leftCol}>
          <div className={styles.sysSlot}>  <SysPanel />  </div>
          <div className={styles.taskSlot}> <TaskPanel /> </div>
          <div className={styles.logSlot}>  <LogPanel />  </div>
        </div>

        {/* right column: mascot + agent */}
        <div className={styles.rightCol}>
          <AgentPanel />
        </div>

      </div>
    </div>
  );
}