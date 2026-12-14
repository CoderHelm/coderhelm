import * as fs from "node:fs";
import * as path from "node:path";
import * as cdk from "aws-cdk-lib";
import * as s3 from "aws-cdk-lib/aws-s3";
import * as iam from "aws-cdk-lib/aws-iam";
import * as cloudfront from "aws-cdk-lib/aws-cloudfront";
import * as lambda from "aws-cdk-lib/aws-lambda";
import * as logs from "aws-cdk-lib/aws-logs";
import * as events from "aws-cdk-lib/aws-events";
import * as targets from "aws-cdk-lib/aws-events-targets";
import { Construct } from "constructs";

// Visit counts for the site and the docs, from CloudFront's own access logs
// (standard logging v2): no cookie, no script in the page, no third party.
//
//   cloudfront/<site|docs>/yyyy/MM/dd/HH/   the raw lines (with IP addresses):
//                                           private, deleted after LOG_DAYS
//   counts/                                 the counts only (lambda/site-traffic)
//
// The staff page (the platform gateway, GET /api/admin/site-traffic) and
// scripts/site-traffic.mjs read counts/summary.json and nothing else.

/** Days the raw lines stay. They hold IP addresses: keep them short-lived. */
export const LOG_DAYS = 30;
export const LOG_PREFIX = "cloudfront/";
export const COUNTS_PREFIX = "counts/";

/**
 * The fields each line keeps: when, who (IP and browser, for the visitor
 * count), what was asked and answered, where from. Never the cookie header.
 */
export const LOG_FIELDS = [
  "date",
  "time",
  "timestamp(ms)",
  "c-ip",
  "cs-method",
  "cs-uri-stem",
  "sc-status",
  "sc-content-type",
  "cs(Referer)",
  "cs(User-Agent)",
  "x-host-header",
  "c-country",
];

/** The bucket's name; the platform gateway reads counts/summary.json there. */
export const siteLogsBucketName = (stage: string) => `coderhelm-${stage}-site-logs`;

export interface TrafficSite {
  /** The log folder under cloudfront/ (lambda/site-traffic/count.js LOG_FOLDER). */
  folder: "site" | "docs";
  distribution: cloudfront.IDistribution;
}

interface SiteTrafficStackProps extends cdk.StackProps {
  stage: string;
  sites: TrafficSite[];
}

/** The counting code, from lib/ (cdk via ts-node) or dist/lib/ (tests). */
function lambdaDir(): string {
  const dirs = [
    path.join(__dirname, "..", "lambda", "site-traffic"),
    path.join(__dirname, "..", "..", "lambda", "site-traffic"),
  ];
  const dir = dirs.find((d) => fs.existsSync(path.join(d, "index.js")));
  if (!dir) throw new Error("lambda/site-traffic is missing");
  return dir;
}

export class SiteTrafficStack extends cdk.Stack {
  readonly bucket: s3.Bucket;

  constructor(scope: Construct, id: string, props: SiteTrafficStackProps) {
    super(scope, id, props);
    const prefix = `coderhelm-${props.stage}`;

    this.bucket = new s3.Bucket(this, "SiteLogs", {
      bucketName: siteLogsBucketName(props.stage),
      blockPublicAccess: s3.BlockPublicAccess.BLOCK_ALL,
      encryption: s3.BucketEncryption.S3_MANAGED,
      enforceSSL: true,
      objectOwnership: s3.ObjectOwnership.BUCKET_OWNER_ENFORCED,
      lifecycleRules: [
        { id: "raw-lines", prefix: LOG_PREFIX, expiration: cdk.Duration.days(LOG_DAYS) },
        { id: "unfinished-uploads", abortIncompleteMultipartUploadAfter: cdk.Duration.days(1) },
      ],
      // The counts are the history; the raw lines go after LOG_DAYS anyway.
      removalPolicy: props.stage === "prod" ? cdk.RemovalPolicy.RETAIN : cdk.RemovalPolicy.DESTROY,
      autoDeleteObjects: props.stage !== "prod",
    });

    // CloudWatch Logs delivers the lines (standard logging v2), only under
    // cloudfront/, only for this account's delivery sources.
    this.bucket.addToResourcePolicy(
      new iam.PolicyStatement({
        sid: "CloudFrontLogDelivery",
        principals: [new iam.ServicePrincipal("delivery.logs.amazonaws.com")],
        actions: ["s3:PutObject"],
        resources: [this.bucket.arnForObjects(`${LOG_PREFIX}*`)],
        conditions: {
          StringEquals: { "s3:x-amz-acl": "bucket-owner-full-control", "aws:SourceAccount": this.account },
          ArnLike: { "aws:SourceArn": `arn:${this.partition}:logs:${this.region}:${this.account}:delivery-source:*` },
        },
      }),
    );

    for (const site of props.sites) {
      const name = `${prefix}-${site.folder}-access`;
      const source = new logs.CfnDeliverySource(this, `${site.folder}LogSource`, {
        name,
        logType: "ACCESS_LOGS",
        resourceArn: this.formatArn({
          service: "cloudfront",
          region: "",
          resource: "distribution",
          resourceName: site.distribution.distributionId,
        }),
      });
      const destination = new logs.CfnDeliveryDestination(this, `${site.folder}LogDestination`, {
        name,
        destinationResourceArn: `${this.bucket.bucketArn}/${LOG_PREFIX.replace(/\/$/, "")}`,
        outputFormat: "json",
      });
      const delivery = new logs.CfnDelivery(this, `${site.folder}LogDelivery`, {
        deliverySourceName: source.name,
        deliveryDestinationArn: destination.attrArn,
        recordFields: LOG_FIELDS,
        s3SuffixPath: `${site.folder}/{yyyy}/{MM}/{dd}/{HH}`,
        s3EnableHiveCompatiblePath: false,
      });
      delivery.addResourceDependency(source);
      delivery.addResourceDependency(destination);
      if (this.bucket.policy) delivery.node.addDependency(this.bucket.policy);
    }

    const counter = new lambda.Function(this, "Counter", {
      functionName: `${prefix}-site-traffic`,
      description: "Counts site and docs visits from the CloudFront access logs",
      runtime: lambda.Runtime.NODEJS_22_X,
      handler: "index.handler",
      code: lambda.Code.fromAsset(lambdaDir()),
      memorySize: 2048,
      timeout: cdk.Duration.minutes(10),
      environment: {
        BUCKET: this.bucket.bucketName,
        LOG_PREFIX,
        COUNTS_PREFIX,
      },
      logGroup: new logs.LogGroup(this, "CounterLogs", {
        retention: logs.RetentionDays.ONE_MONTH,
        removalPolicy: cdk.RemovalPolicy.DESTROY,
      }),
    });
    this.bucket.grantRead(counter, `${LOG_PREFIX}*`);
    this.bucket.grantReadWrite(counter, `${COUNTS_PREFIX}*`);

    new events.Rule(this, "CounterSchedule", {
      ruleName: `${prefix}-site-traffic`,
      description: "Count site and docs visits every 15 minutes",
      schedule: events.Schedule.rate(cdk.Duration.minutes(15)),
      targets: [new targets.LambdaFunction(counter, { retryAttempts: 0 })],
    });

    new cdk.CfnOutput(this, "CountsUrl", { value: `s3://${this.bucket.bucketName}/${COUNTS_PREFIX}summary.json` });
  }
}
