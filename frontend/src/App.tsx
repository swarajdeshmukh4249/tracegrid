import { Navigate, Route, Routes } from "react-router-dom";
import Landing from "./Landing";
import FiuLayout from "./fiu/FiuLayout";
import Dashboard from "./fiu/Dashboard";
import Cases from "./fiu/Cases";
import GraphPage from "./fiu/GraphPage";
import Transactions from "./fiu/Transactions";
import Accounts from "./fiu/Accounts";
import { BankLogin, BankRegister } from "./bank/BankAuth";
import { BankLayout, BankOverview, BankStatement, BankTransfer } from "./bank/BankApp";

export default function App() {
  return (
    <Routes>
      <Route path="/" element={<Landing />} />

      <Route path="/fiu" element={<FiuLayout />}>
        <Route index element={<Dashboard />} />
        <Route path="cases" element={<Cases />} />
        <Route path="graph" element={<GraphPage />} />
        <Route path="transactions" element={<Transactions />} />
        <Route path="accounts" element={<Accounts />} />
      </Route>

      <Route path="/bank/login" element={<BankLogin />} />
      <Route path="/bank/register" element={<BankRegister />} />
      <Route path="/bank" element={<BankLayout />}>
        <Route index element={<BankOverview />} />
        <Route path="transfer" element={<BankTransfer />} />
        <Route path="statement" element={<BankStatement />} />
      </Route>

      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
