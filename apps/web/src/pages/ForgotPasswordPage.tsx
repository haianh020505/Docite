import { Navigate } from "react-router-dom";

export default function ForgotPasswordPage() {
  return <Navigate to="/auth?recovery=1" replace />;
}
