import * as cdk from "aws-cdk-lib";
import * as s3 from "aws-cdk-lib/aws-s3";
import * as s3deploy from "aws-cdk-lib/aws-s3-deployment";
import * as cloudfront from "aws-cdk-lib/aws-cloudfront";
import * as origins from "aws-cdk-lib/aws-cloudfront-origins";
import * as acm from "aws-cdk-lib/aws-certificatemanager";
import * as route53 from "aws-cdk-lib/aws-route53";
import * as targets from "aws-cdk-lib/aws-route53-targets";
import { Construct } from "constructs";
import {
  NextExportDeployment,
  NOT_FOUND_PAGE,
  PAGE_CACHE_CONTROL,
  checkFunctionSize,
  notFoundStatusCode,
  pageRoutes,
  routeTable,
} from "./static-site";

/**
 * Where coderhelm.com/install sends `curl -fsSL ... | sh`: the runner's
 * install script in coderhelm-platform, as it is on main. The script never
 * downloads the runner from where it was served: it installs only a GitHub
 * release of coderhelm-platform whose signature it checks first.
 */
export const RUNNER_INSTALL_SCRIPT =
  "https://raw.githubusercontent.com/CoderHelm/coderhelm-platform/main/scripts/runner/install.sh";

interface FrontendStackProps extends cdk.StackProps {
  stage: string;
  webAclArn: string;
  /** The site's static export. Defaults to ../out. */
  outDir?: string;
}

export class FrontendStack extends cdk.Stack {
  constructor(scope: Construct, id: string, props: FrontendStackProps) {
    super(scope, id, props);

    const prefix = `coderhelm-${props.stage}`;
    const domainNames = ["coderhelm.com", "www.coderhelm.com", "coderhelm.ai", "www.coderhelm.ai"];
    const outDir = props.outDir ?? "../out";

    // Route53 hosted zone (must exist in the account)
    const hostedZone = route53.HostedZone.fromLookup(this, "Zone", {
      domainName: "coderhelm.com",
    });

    const aiHostedZone = route53.HostedZone.fromLookup(this, "AiZone", {
      domainName: "coderhelm.ai",
    });

    // ACM wildcard certificate (us-east-1 for CloudFront)
    const certificate = new acm.Certificate(this, "Certificate", {
      domainName: "coderhelm.com",
      subjectAlternativeNames: ["*.coderhelm.com", "coderhelm.ai", "*.coderhelm.ai"],
      validation: acm.CertificateValidation.fromDnsMultiZone({
        "coderhelm.com": hostedZone,
        "*.coderhelm.com": hostedZone,
        "coderhelm.ai": aiHostedZone,
        "*.coderhelm.ai": aiHostedZone,
      }),
    });

    // S3 bucket for static site
    const siteBucket = new s3.Bucket(this, "SiteBucket", {
      bucketName: `${prefix}-frontend`,
      blockPublicAccess: s3.BlockPublicAccess.BLOCK_ALL,
      encryption: s3.BucketEncryption.S3_MANAGED,
      removalPolicy:
        props.stage === "prod"
          ? cdk.RemovalPolicy.RETAIN
          : cdk.RemovalPolicy.DESTROY,
      autoDeleteObjects: props.stage !== "prod",
    });

    // CloudFront OAC
    const oac = new cloudfront.S3OriginAccessControl(this, "OAC", {
      originAccessControlName: `${prefix}-oac`,
    });

    // Security headers policy
    const responseHeadersPolicy = new cloudfront.ResponseHeadersPolicy(
      this,
      "SecurityHeaders",
      {
        responseHeadersPolicyName: `${prefix}-security-headers`,
        securityHeadersBehavior: {
          strictTransportSecurity: {
            accessControlMaxAge: cdk.Duration.days(365),
            includeSubdomains: true,
            preload: true,
            override: true,
          },
          contentTypeOptions: { override: true },
          frameOptions: {
            frameOption: cloudfront.HeadersFrameOption.DENY,
            override: true,
          },
          xssProtection: {
            protection: true,
            modeBlock: true,
            override: true,
          },
          referrerPolicy: {
            referrerPolicy:
              cloudfront.HeadersReferrerPolicy.STRICT_ORIGIN_WHEN_CROSS_ORIGIN,
            override: true,
          },
          contentSecurityPolicy: {
            contentSecurityPolicy:
              "default-src 'self'; script-src 'self' 'unsafe-inline' https://www.googletagmanager.com; style-src 'self' 'unsafe-inline'; img-src 'self' data: https:; connect-src 'self' https://api.coderhelm.com https://*.google-analytics.com https://*.analytics.google.com https://www.googletagmanager.com; font-src 'self'",
            override: true,
          },
        },
        customHeadersBehavior: {
          customHeaders: [
            {
              header: "Permissions-Policy",
              value: "camera=(), microphone=(), geolocation=()",
              override: true,
            },
          ],
        },
      }
    );

    // Rewrite directory paths to index.html and redirect coderhelm.ai / www → coderhelm.com
    const urlRewrite = new cloudfront.Function(this, "UrlRewrite", {
      functionName: `${prefix}-site-url-rewrite`,
      code: cloudfront.FunctionCode.fromInline(checkFunctionSize("UrlRewrite", `
var PAGES = ${routeTable(pageRoutes(outDir))};
function handler(event) {
  var request = event.request;
  var host = request.headers.host && request.headers.host.value;
  if (host && (host.indexOf('coderhelm.ai') !== -1 || host.indexOf('www.coderhelm.com') !== -1)) {
    return {
      statusCode: 301,
      statusDescription: 'Moved Permanently',
      headers: { location: { value: 'https://coderhelm.com' + request.uri } }
    };
  }
  var uri = request.uri;
  if (uri.startsWith('/errors/') || uri.startsWith('/_next/')) return request;
  // The runner's install script: curl -fsSL https://coderhelm.com/install | sh
  // A redirect to coderhelm-platform's own scripts/runner/install.sh on
  // main (curl -L follows it), so there is no copy here to go stale.
  if (uri === '/install' || uri === '/install/' || uri === '/install.sh') {
    return {
      statusCode: 302,
      statusDescription: 'Found',
      headers: {
        location: { value: ${JSON.stringify(RUNNER_INSTALL_SCRIPT)} },
        'cache-control': { value: 'no-store' }
      }
    };
  }
  // A path that is no page of the site opens the 404 page here (the
  // distribution has no 404 error response; see static-site.ts).
  if (uri.endsWith('/') || uri.indexOf('.') === -1) {
    var page = uri.endsWith('/') ? uri : uri + '/';
    if (!PAGES[page]) {
      request.uri = ${JSON.stringify(NOT_FOUND_PAGE)};
      return request;
    }
  }
  // Agents that ask for Markdown get the page's Markdown twin (built next to
  // every page as /<page>.md, and /index.md for the home page).
  var accept = request.headers.accept && request.headers.accept.value;
  if (accept && accept.indexOf('text/markdown') !== -1 && (uri.endsWith('/') || uri.indexOf('.') === -1)) {
    var path = uri;
    while (path.length > 0 && path.charAt(path.length - 1) === '/') { path = path.slice(0, -1); }
    request.uri = path === '' ? '/index.md' : path + '.md';
    return request;
  }
  if (uri.endsWith('/')) {
    request.uri = uri + 'index.html';
  } else if (uri.indexOf('.') === -1) {
    request.uri = uri + '/index.html';
  }
  return request;
}
      `)),
      runtime: cloudfront.FunctionRuntime.JS_2_0,
    });

    // Pages are served as HTML or Markdown depending on Accept, so tell every
    // cache between us and the reader that the response varies by it. The
    // 404 page served for an unknown path goes out as a 404.
    const varyAccept = new cloudfront.Function(this, "VaryAccept", {
      functionName: `${prefix}-site-vary-accept`,
      code: cloudfront.FunctionCode.fromInline(notFoundStatusCode(`
  if (uri.endsWith('.html') || uri.endsWith('.md')) {
    response.headers['vary'] = { value: 'Accept' };
  }`)),
      runtime: cloudfront.FunctionRuntime.JS_2_0,
    });

    // CloudFront distribution
    const distribution = new cloudfront.Distribution(this, "Distribution", {
      defaultBehavior: {
        // LIST lets S3 answer a missing file with 404 instead of 403.
        origin: origins.S3BucketOrigin.withOriginAccessControl(siteBucket, {
          originAccessControl: oac,
          originAccessLevels: [cloudfront.AccessLevel.READ, cloudfront.AccessLevel.LIST],
        }),
        viewerProtocolPolicy:
          cloudfront.ViewerProtocolPolicy.REDIRECT_TO_HTTPS,
        cachePolicy: cloudfront.CachePolicy.CACHING_OPTIMIZED,
        responseHeadersPolicy,
        functionAssociations: [
          {
            function: urlRewrite,
            eventType: cloudfront.FunctionEventType.VIEWER_REQUEST,
          },
          {
            function: varyAccept,
            eventType: cloudfront.FunctionEventType.VIEWER_RESPONSE,
          },
        ],
      },
      defaultRootObject: "index.html",
      webAclId: props.webAclArn,
      domainNames,
      certificate,
      // Branded error pages. These apply to every path, scripts included,
      // so there is no 404 entry: unknown pages get the 404 page from
      // UrlRewrite, and a missing /_next/ file stays a plain 404. With LIST
      // access S3 answers a missing key with 404, so a 403 comes from the WAF.
      errorResponses: [
        {
          httpStatus: 403,
          responseHttpStatus: 404,
          responsePagePath: "/errors/404.html",
          ttl: cdk.Duration.minutes(5),
        },
        {
          httpStatus: 500,
          responseHttpStatus: 500,
          responsePagePath: "/errors/500.html",
          ttl: cdk.Duration.seconds(10),
        },
        {
          httpStatus: 503,
          responseHttpStatus: 503,
          responsePagePath: "/errors/503.html",
          ttl: cdk.Duration.seconds(10),
        },
      ],
    });

    // DNS: coderhelm.com → CloudFront
    new route53.ARecord(this, "ApexAlias", {
      zone: hostedZone,
      recordName: "coderhelm.com",
      target: route53.RecordTarget.fromAlias(
        new targets.CloudFrontTarget(distribution)
      ),
    });

    // DNS: www.coderhelm.com → CloudFront
    new route53.ARecord(this, "WwwAlias", {
      zone: hostedZone,
      recordName: "www.coderhelm.com",
      target: route53.RecordTarget.fromAlias(
        new targets.CloudFrontTarget(distribution)
      ),
    });

    // DNS: coderhelm.ai → CloudFront (redirects to coderhelm.com)
    new route53.ARecord(this, "AiApexAlias", {
      zone: aiHostedZone,
      recordName: "coderhelm.ai",
      target: route53.RecordTarget.fromAlias(
        new targets.CloudFrontTarget(distribution)
      ),
    });

    // DNS: www.coderhelm.ai → CloudFront (redirects to coderhelm.com)
    new route53.ARecord(this, "AiWwwAlias", {
      zone: aiHostedZone,
      recordName: "www.coderhelm.ai",
      target: route53.RecordTarget.fromAlias(
        new targets.CloudFrontTarget(distribution)
      ),
    });

    // Site build: /_next/ files first and kept across deploys, then the
    // pages that name them (see static-site.ts). Markdown and llms.txt go up
    // in their own deployments below.
    new NextExportDeployment(this, "DeploySite", {
      bucket: siteBucket,
      distribution,
      outDir,
      pageExclude: ["*.md", "llms.txt", "llms-full.txt"],
    });

    // Markdown twins and llms.txt files for agents, with an explicit UTF-8
    // charset (S3 would otherwise serve text/markdown with no charset).
    new s3deploy.BucketDeployment(this, "DeployMarkdown", {
      sources: [s3deploy.Source.asset(outDir)],
      destinationBucket: siteBucket,
      include: ["*.md"],
      exclude: ["*"],
      contentType: "text/markdown; charset=utf-8",
      cacheControl: [
        s3deploy.CacheControl.setPublic(),
        s3deploy.CacheControl.maxAge(cdk.Duration.hours(1)),
        s3deploy.CacheControl.sMaxAge(cdk.Duration.days(1)),
      ],
    });
    new s3deploy.BucketDeployment(this, "DeployLlmsTxt", {
      sources: [s3deploy.Source.asset(outDir)],
      destinationBucket: siteBucket,
      include: ["llms.txt", "llms-full.txt"],
      exclude: ["*"],
      contentType: "text/plain; charset=utf-8",
      cacheControl: [
        s3deploy.CacheControl.setPublic(),
        s3deploy.CacheControl.maxAge(cdk.Duration.hours(1)),
        s3deploy.CacheControl.sMaxAge(cdk.Duration.days(1)),
      ],
    });

    // Error pages: the shared 403/5xx pages, and the site's own 404 page
    // (src/app/not-found.tsx), which the site build writes to errors/404.html
    // with the site's header, footer and cookie card.
    new s3deploy.BucketDeployment(this, "DeployErrorPages", {
      sources: [s3deploy.Source.asset("./error-pages")],
      destinationBucket: siteBucket,
      destinationKeyPrefix: "errors",
      exclude: ["404.html"],
      prune: false,
    });
    new s3deploy.BucketDeployment(this, "DeployNotFoundPage", {
      sources: [s3deploy.Source.asset(outDir)],
      destinationBucket: siteBucket,
      include: ["errors/404.html"],
      exclude: ["*"],
      prune: false,
      cacheControl: [s3deploy.CacheControl.fromString(PAGE_CACHE_CONTROL)],
    });

    // Outputs
    new cdk.CfnOutput(this, "DistributionUrl", {
      value: `https://${distribution.distributionDomainName}`,
    });
    new cdk.CfnOutput(this, "DistributionId", {
      value: distribution.distributionId,
    });
  }
}
