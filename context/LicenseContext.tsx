import React, { createContext, useContext } from "react";
import type { LicenseStatus } from "@/utils/license";

interface LicenseContextValue {
  deviceId: string;
  licenseStatus: LicenseStatus | null;
  checkAgain: (() => Promise<LicenseStatus | null>) | null;
}

const LicenseContext = createContext<LicenseContextValue>({
  deviceId: "",
  licenseStatus: null,
  checkAgain: null,
});

export function LicenseProvider({
  deviceId,
  licenseStatus,
  checkAgain,
  children,
}: {
  deviceId: string;
  licenseStatus: LicenseStatus | null;
  checkAgain: () => Promise<LicenseStatus | null>;
  children: React.ReactNode;
}) {
  return (
    <LicenseContext.Provider value={{ deviceId, licenseStatus, checkAgain }}>
      {children}
    </LicenseContext.Provider>
  );
}

export function useLicenseInfo() {
  return useContext(LicenseContext);
}
