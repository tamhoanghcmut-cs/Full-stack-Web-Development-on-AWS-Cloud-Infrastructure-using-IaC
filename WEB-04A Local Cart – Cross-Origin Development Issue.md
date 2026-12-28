# J7 PROJECT – SHORT TECHNICAL REPORT
**Subject:** WEB-04A Local Cart – Cross-Origin Development Issue  
**Status:** Identified – Configuration adjustment recommended

### 1. Issue Description
The Add to Cart functionality works correctly when accessing the application through `http://localhost:3000`, but does not work as expected when accessing it through `http://172.16.0.2:3000`.

### 2. Root Cause Analysis
The two URLs represent different browser origins. Therefore, they maintain separate LocalStorage data.

Additionally, Next.js reports a cross-origin restriction:

```text
Blocked cross-origin request to Next.js dev resource /_next/hmr
from "172.16.0.2".
```

This indicates that the development server restricts access to certain development resources from the LAN IP address.

### 3. Impact
- Local Cart functionality is confirmed to work on localhost.
- LocalStorage data is isolated between localhost and the LAN IP.
- Hot Module Replacement (HMR) connections are interrupted when accessing through the LAN IP.
- LAN-based development and testing may be unreliable until the configuration is adjusted.

### 4. Proposed Resolution
Update the Next.js configuration by adding the LAN IP to `allowedDevOrigins`:

```typescript
const nextConfig = {
  allowedDevOrigins: ["172.16.0.2"],
};

export default nextConfig;
```

Restart the development server and retest the application through the LAN IP.

### 5. Conclusion
The issue appears to be related to development-origin configuration rather than a confirmed defect in the Local Cart business logic.

The current recommendation is to use `localhost:3000` for local development and configure `allowedDevOrigins` when LAN access is required.

**Next Action:** Verify Add to Cart, LocalStorage persistence, and HMR functionality through the LAN IP after applying the configuration change.
