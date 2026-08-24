def codeCommittedBy                 = ''
def commitId                        = ''
def status                          = ''
def selectedEnvironment             = ''
def selectedVariables               = ''
def isApproverAdmin                 = ''
def APPROVED_BY                     = ''
def SKIP_STAGE_SONAR                = ''
def SKIP_STAGE_LAMBDA_LAYER_REPO    = ''
def SKIP_STAGE_SYNC_API             = ''
def SKIP_STAGE_ADMIN_API            = ''
def SKIP_STAGE_AGENT_API            = ''
def SKIP_STAGE_WS_API               = ''
def SKIP_STAGE_AUTH_API             = ''
def SKIP_STAGE_MASTER_CONFIG_API    = ''
def SKIP_STAGE_OMNI_CHAT_API        = ''
def SKIP_STAGE_REPORTING_API        = ''
def SKIP_STAGE_REPORTING_WS_API     = ''
def SKIP_STAGE_SUPERVISOR_API       = ''
def SKIP_STAGE_THIRD_PARTY_API      = ''
def SKIP_STAGE_EVALUATIONS_API      = ''
def SKIP_STAGE_AI_API               = ''
def SKIP_STAGE_DATA_PURGE_API       = ''
def ORG                             = ''
def ENV                             = ''
def ACCOUNT                         = ''
def AWS_DEFAULT_REGION              = ''
def AWS_ACCOUNT_ID                  = ''
def ENV_AFFECTED                    = ''

def default_tags = [
        'Department': 'DevOps',
        'PrimaryContact': 'tayyab.gilani@omningage.cloud',
        'Terraform': 'True',
        'ProjectName': 'Omningage',
        'Environment': 'dev'
    ]

pipeline {
    agent any
    options {
        skipDefaultCheckout() // This will skip the default checkout stage
    }
    environment {
        APP_REPO_URL1 = 'https://tayyabgilani96@bitbucket.org/omningage/omni_backend.git'
        ACCESS_TOKEN  = 'Bitbucket-App-Token'
        CURRENT_BRANCH_NAME = "${BRANCH_NAME}"

        version = 'v4.1.0'

        ORG                 = '' //"om-aws"
        ENV                 = '' //"dev"
        ACCOUNT             = '' //"saas-6448"
        AWS_DEFAULT_REGION  = '' //eu-central-1"
        AWS_ACCOUNT_ID          = '' //
        selectedEnvironment = ''
        selectedVariables   = ''
        SONARQUBE_SCANNER_HOME = tool name: 'sonarscanner', type: 'hudson.plugins.sonar.SonarRunnerInstallation'
        APPROVED_BY = 'N/A'
        isApproverAdmin = ''
        codeCommittedBy = 'N/A'
        commitId = 'N/A'
        sonarReportUrl = 'N/A'
        DEPLOY_TIME = ''
        ENV_AFFECTED    = ''

        WEBHOOK_URL = credentials('TEAMS_WEBHOOK_URL')
        // Variables for stage skipping
        SKIP_STAGE_SONAR = ''
        SKIP_STAGE_LAMBDA_LAYER_REPO = ''
        SKIP_STAGE_SYNC_API = ''
        SKIP_STAGE_ADMIN_API = ''
        SKIP_STAGE_AGENT_API = ''
        SKIP_STAGE_WS_API = ''
        SKIP_STAGE_AUTH_API = ''
        SKIP_STAGE_MASTER_CONFIG_API = ''
        SKIP_STAGE_OMNI_CHAT_API = ''
        SKIP_STAGE_REPORTING_API = ''
        SKIP_STAGE_REPORTING_WS_API = ''
        SKIP_STAGE_SUPERVISOR_API = ''
        SKIP_STAGE_THIRD_PARTY_API = ''
        SKIP_STAGE_EVALUATIONS_API = ''
        SKIP_STAGE_AI_API          = ''
        SKIP_STAGE_DATA_PURGE_API  = ''
    }

    stages {
        stage('Checkout Repo') {
            when {
                expression { return CURRENT_BRANCH_NAME.contains('feature') || CURRENT_BRANCH_NAME.contains('fix') || CURRENT_BRANCH_NAME.contains('release') }
            }
            steps {
                    // dir(APP_REPO_DIR1) {
                    checkout([$class: 'GitSCM',
                        branches: [[name: CURRENT_BRANCH_NAME]],
                        userRemoteConfigs: [[credentialsId: env.ACCESS_TOKEN, url: env.APP_REPO_URL1]]])
                // }
                script {
                    codeCommittedBy = getCommitInfo().committerName
                    commitId = getCommitInfo().commitId
                }
            }
        }

        stage('Select Environment for deployment (dev)') {
            when {
                expression { return CURRENT_BRANCH_NAME.contains('feature') || CURRENT_BRANCH_NAME.contains('fix') }
            }
            steps {
                script {
                    sendTeamsNotification("""**Build started**<br><br>
                                             Please <font color=#439FE0> **$STAGE_NAME**</font> <br><br>
                                             <font color='#FFFF00'><b> [ WARN ] Deployment will be automatically abort in case no input is provided. </b></font><br><br>
                                             ""","${WEBHOOK_URL}",status = 'Waiting for Input')

                    timeout(time: 60, unit: 'SECONDS') {
                        def userInput = input(
                        id: 'environmentInput',
                        message: 'Select the Environment:',
                        submitterParameter: 'USER',
                        parameters: [
                            [$class: 'ChoiceParameter',
                                choiceType: 'PT_SINGLE_SELECT',
                                description: 'Select the Environment Name from the Dropdown List',
                                filterLength: 1,
                                filterable: false,
                                name: 'Environment',
                                randomName: 'choice-parameter-5631314439613978',
                                script: [
                                    $class: 'GroovyScript',
                                    fallbackScript: [
                                        classpath: [],
                                        sandbox: false,
                                        script:
                                            'return[\'Could not get Environment\']'
                                    ],
                                    script: [
                                        classpath: [],
                                        sandbox: true,
                                        script:
                                            'return["dev-6448-fra", "devops-7882-lon"]'
                                    ]
                                ]
                            ],
                            [$class: 'CascadeChoiceParameter',
                                choiceType: 'PT_CHECKBOX',
                                description: 'Select the Variables from the List',
                                filterLength: 1,
                                filterable: false,
                                name: 'Variables',
                                randomName: 'choice-parameter-5631314456178619',
                                referencedParameters: 'Environment',
                                script: [
                                    $class: 'GroovyScript',
                                    fallbackScript: [
                                        classpath: [],
                                        sandbox: false,
                                        script:
                                            'return[\'Could not get Environment from Environment Param\']'
                                    ],
                                    script: [
                                        classpath: [],
                                        sandbox: true,
                                        script:
                                            '''
                                            if (Environment.equals("dev-6448-fra")) {
                                                return ["ENV_AFFECTED: [ dev ]:selected", "ORG:om-saas:selected", "ENV:dev:selected", "ACCOUNT:6448-fra:selected", "AWS_DEFAULT_REGION:eu-central-1:selected", "AWS_ACCOUNT_ID:066822256448:selected"]
                                            }
                                            else if (Environment.equals("devops-7882-lon")) {
                                                return ["ENV_AFFECTED: [ devops ]:selected", "ORG:om-saas:selected", "ENV:devops:selected", "ACCOUNT:7882-lon:selected", "AWS_DEFAULT_REGION:eu-west-2:selected", "AWS_ACCOUNT_ID:040227297882:selected"]
                                            }
                                            '''
                                    ]
                                ]
                            ]
                        ]
                    )
                        selectedEnvironment = userInput.Environment
                        selectedVariables = userInput.Variables
                        APPROVED_BY = "${userInput['USER']}"
                    }
                }
            }
        }

        stage('Select Environment') {
            when {
                expression { return CURRENT_BRANCH_NAME.contains('release') }
            }
            steps {
                script {
                    sendTeamsNotification("""**Build started**<br><br>
                                             Please <font color=#439FE0> **$STAGE_NAME**</font> <br><br>
                                             <font color='#FFFF00'><b> [ WARN ] Deployment will be automatically abort in case no input is provided. </b></font><br><br>
                                             ""","${WEBHOOK_URL}",status = 'Waiting for Input')

                    timeout(time: 60, unit: 'SECONDS') {
                        def userInput = input(
                        id: 'environmentInput',
                        message: 'Select the Environment:',
                        submitterParameter: 'USER',
                        parameters: [
                            [$class: 'ChoiceParameter',
                                choiceType: 'PT_SINGLE_SELECT',
                                description: 'Select the Environment Name from the Dropdown List',
                                filterLength: 1,
                                filterable: false,
                                name: 'Environment',
                                randomName: 'choice-parameter-5631314439613978',
                                script: [
                                    $class: 'GroovyScript',
                                    fallbackScript: [
                                        classpath: [],
                                        sandbox: false,
                                        script:
                                            'return[\'Could not get Environment\']'
                                    ],
                                    script: [
                                        classpath: [],
                                        sandbox: false,
                                        script:
                                            'return["dev-6448-fra", "qa-2976-fra", "devops-7882-lon", "sales-2248-lon", "uat-9218-lon", "uat-9218-vir", "prod-0882-lon", "prod-0882-fra", "prod-0882-syd", "prod-7521-lon", "dev-0555-fra", "prod-0141-fra"]'
                                    ]
                                ]
                            ],
                            [$class: 'CascadeChoiceParameter',
                                choiceType: 'PT_CHECKBOX',
                                description: 'Select the Variables from the List',
                                filterLength: 1,
                                filterable: false,
                                name: 'Variables',
                                randomName: 'choice-parameter-5631314456178619',
                                referencedParameters: 'Environment',
                                script: [
                                    $class: 'GroovyScript',
                                    fallbackScript: [
                                        classpath: [],
                                        sandbox: false,
                                        script:
                                            'return[\'Could not get Environment from Environment Param\']'
                                    ],
                                    script: [
                                        classpath: [],
                                        sandbox: false,
                                        script:
                                            '''
                                            if (Environment.equals("devops-7882-lon")) {
                                                return ["ENV_AFFECTED: [ devops ]", "ORG:om-saas:selected", "ENV:devops:selected", "ACCOUNT:7882-lon:selected", "AWS_DEFAULT_REGION:eu-west-2:selected", "AWS_ACCOUNT_ID:040227297882:selected"]
                                            }
                                            else if (Environment.equals("sales-2248-lon")) {
                                                return ["ENV_AFFECTED: [ sales ]:selected", "ORG:om-saas:selected", "ENV:sales:selected", "ACCOUNT:2248-lon:selected", "AWS_DEFAULT_REGION:eu-west-2:selected", "AWS_ACCOUNT_ID:250992902248:selected"]
                                            }
                                            else if (Environment.equals("uat-9218-lon")) {
                                                return ["ENV_AFFECTED: [ cfl-uat-demo-ascensos-northstar-uat ]:selected", "ORG:om-saas:selected", "ENV:uat:selected", "ACCOUNT:9218-lon:selected", "AWS_DEFAULT_REGION:eu-west-2:selected", "AWS_ACCOUNT_ID:162121119218:selected"]
                                            }
                                            else if (Environment.equals("uat-9218-vir")) {
                                                return ["ENV_AFFECTED:omni-telia:selected", "ORG:om-saas:selected", "ENV:uat:selected", "ACCOUNT:9218-vir:selected", "AWS_DEFAULT_REGION:us-east-1:selected", "AWS_ACCOUNT_ID:162121119218:selected"]
                                            }
                                            else if (Environment.equals("prod-0882-lon")) {
                                                return ["ENV_AFFECTED: [ CFL ]:selected", "ORG:om-saas:selected", "ENV:prod:selected", "ACCOUNT:0882-lon:selected", "AWS_DEFAULT_REGION:eu-west-2:selected", "AWS_ACCOUNT_ID:872793020882:selected"]
                                            }
                                            else if (Environment.equals("prod-0882-syd")) {
                                                return ["ENV_AFFECTED:[ MOE-DI-boomerang ]:selected", "ORG:om-saas:selected", "ENV:prod:selected", "ACCOUNT:0882-syd:selected", "AWS_DEFAULT_REGION:ap-southeast-2:selected", "AWS_ACCOUNT_ID:872793020882:selected"]
                                            }
                                            else if (Environment.equals("prod-0882-fra")) {
                                                return ["ENV_AFFECTED: [ dialect ]:selected", "ORG:om-saas:selected", "ENV:prod:selected", "ACCOUNT:0882-fra:selected", "AWS_DEFAULT_REGION:eu-central-1:selected", "AWS_ACCOUNT_ID:872793020882:selected"]
                                            }
                                            else if (Environment.equals("prod-7521-lon")) {
                                                return ["ENV_AFFECTED: [ northstar-bluemartini ]:selected", "ORG:om-saas:selected", "ENV:prod:selected", "ACCOUNT:7521-lon:selected", "AWS_DEFAULT_REGION:eu-west-2:selected", "AWS_ACCOUNT_ID:370276317521:selected"]
                                            }
                                            else if (Environment.equals("dev-6448-fra")) {
                                                return ["ENV_AFFECTED: [ dev ]:selected", "ORG:om-saas:selected", "ENV:dev:selected", "ACCOUNT:6448-fra:selected", "AWS_DEFAULT_REGION:eu-central-1:selected", "AWS_ACCOUNT_ID:066822256448:selected"]
                                            }
                                            else if (Environment.equals("qa-2976-fra")) {
                                                return ["ENV_AFFECTED: [ qa ]:selected", "ORG:om-saas:selected", "ENV:qa:selected", "ACCOUNT:2976-fra:selected", "AWS_DEFAULT_REGION:eu-central-1:selected", "AWS_ACCOUNT_ID:029329232976:selected"]
                                            }
                                            else if (Environment.equals("prod-0141-fra")) {
                                                return ["ENV_AFFECTED: [ ascensos ]:selected", "ORG:om-saas:selected", "ENV:prod:selected", "ACCOUNT:0141-fra:selected", "AWS_DEFAULT_REGION:eu-central-1:selected", "AWS_ACCOUNT_ID:760732010141:selected"]
                                            }
                                            else if (Environment.equals("dev-0555-fra")) {
                                                return ["ENV_AFFECTED: [ dev-ascensos ]:selected", "ORG:om-saas:selected", "ENV:dev:selected", "ACCOUNT:0555-fra:selected", "AWS_DEFAULT_REGION:eu-central-1:selected", "AWS_ACCOUNT_ID:139157190555:selected"]
                                            }
                                            '''
                                    ]
                                ]
                            ]
                        ]
                    )
                        selectedEnvironment = userInput.Environment
                        selectedVariables = userInput.Variables
                        APPROVED_BY = "${userInput['USER']}"
                    }
                }
            }
        }

        stage('Choose stages to skip!') {
            steps {
                script {
                    sendTeamsNotification("""**Build Paused**<br><br>
                                             Please <font color=#439FE0> **$STAGE_NAME**</font> <br><br>
                                             <font color='#FFFF00'><b> [ WARN ] Deployment will be automatically abort in case no input is provided. </b></font><br><br>
                                             ""","${WEBHOOK_URL}",status = 'Waiting for Input')
                    timeout(time: 60, unit: 'SECONDS') {
                        def userInput = input(
                    id: 'userInput', message: 'Which stages would you like to skip?',
                    parameters: [
                        // booleanParam(name: 'SKIP_STAGE_SONAR', description: 'Skip Sonar Stage', defaultValue: false),
                        booleanParam(name: 'SKIP_STAGE_LAMBDA_LAYER_REPO', description: 'Skip Lambda Layer Repo Stage', defaultValue: false),
                        booleanParam(name: 'SKIP_STAGE_SYNC_API', description: 'Skip Sync API Stage', defaultValue: false),
                        booleanParam(name: 'SKIP_STAGE_ADMIN_API', description: 'Skip Admin API Stage', defaultValue: false),
                        booleanParam(name: 'SKIP_STAGE_AGENT_API', description: 'Skip Agent API Stage', defaultValue: false),
                        booleanParam(name: 'SKIP_STAGE_WS_API', description: 'Skip WS API Stage', defaultValue: false),
                        booleanParam(name: 'SKIP_STAGE_AUTH_API', description: 'Skip Auth API Stage', defaultValue: false),
                        booleanParam(name: 'SKIP_STAGE_MASTER_CONFIG_API', description: 'Skip Master Config API Stage', defaultValue: false),
                        booleanParam(name: 'SKIP_STAGE_OMNI_CHAT_API', description: 'Skip Omni Chat API Stage', defaultValue: false),
                        booleanParam(name: 'SKIP_STAGE_REPORTING_API', description: 'Skip Reporting API Stage', defaultValue: false),
                        booleanParam(name: 'SKIP_STAGE_REPORTING_WS_API', description: 'Skip Reporting WS API Stage', defaultValue: false),
                        booleanParam(name: 'SKIP_STAGE_SUPERVISOR_API', description: 'Skip Supervisor API Stage', defaultValue: false),
                        booleanParam(name: 'SKIP_STAGE_THIRD_PARTY_API', description: 'Skip Third Party API Stage', defaultValue: false),
                        booleanParam(name: 'SKIP_STAGE_EVALUATIONS_API', description: 'Skip Evaluations API Stage', defaultValue: false),
                        booleanParam(name: 'SKIP_STAGE_AI_API', description: 'Skip AI API Stage', defaultValue: false),
                        booleanParam(name: 'SKIP_STAGE_DATA_PURGE_API', description: 'Skip Data Purge API Stage', defaultValue: false),
                    ]
                )

                        // Set environment variables based on user input
                        SKIP_STAGE_LAMBDA_LAYER_REPO = userInput['SKIP_STAGE_LAMBDA_LAYER_REPO']
                        SKIP_STAGE_SYNC_API = userInput['SKIP_STAGE_SYNC_API']
                        SKIP_STAGE_ADMIN_API = userInput['SKIP_STAGE_ADMIN_API']
                        SKIP_STAGE_AGENT_API = userInput['SKIP_STAGE_AGENT_API']
                        SKIP_STAGE_WS_API = userInput['SKIP_STAGE_WS_API']
                        SKIP_STAGE_AUTH_API = userInput['SKIP_STAGE_AUTH_API']
                        SKIP_STAGE_MASTER_CONFIG_API = userInput['SKIP_STAGE_MASTER_CONFIG_API']
                        SKIP_STAGE_OMNI_CHAT_API = userInput['SKIP_STAGE_OMNI_CHAT_API']
                        SKIP_STAGE_REPORTING_API = userInput['SKIP_STAGE_REPORTING_API']
                        SKIP_STAGE_REPORTING_WS_API = userInput['SKIP_STAGE_REPORTING_WS_API']
                        SKIP_STAGE_SUPERVISOR_API = userInput['SKIP_STAGE_SUPERVISOR_API']
                        SKIP_STAGE_THIRD_PARTY_API = userInput['SKIP_STAGE_THIRD_PARTY_API']
                        SKIP_STAGE_EVALUATIONS_API = userInput['SKIP_STAGE_EVALUATIONS_API']
                        SKIP_STAGE_AI_API = userInput['SKIP_STAGE_AI_API']
                        SKIP_STAGE_DATA_PURGE_API = userInput['SKIP_STAGE_DATA_PURGE_API']
                    }
                }
            }
        }
        stage('Process Variables') {
            steps {
                script {
                    echo "------------Selected Environment----------: ${selectedEnvironment}"
                    echo "------------Selected Variables------------: ${selectedVariables}"
                    if (selectedVariables.equals('Could not get Environment from Environment Param')) {
                        echo 'Must be the first build after Pipeline deployment.  Aborting the build'
                        currentBuild.result = 'ABORTED'
                        return
                    }

                    // Split the string based on the comma delimiter
                    def variablesArray = selectedVariables.split(',')

                    // Iterate over the array and extract values
                    variablesArray.each { variable ->
                        def keyValue = variable.split(':')
                        def key = keyValue[0].trim()
                        def value = keyValue[1].trim()

                        switch (key) {
                            case 'ORG':
                                ORG = value
                                break
                            case 'ENV':
                                ENV = value
                                break
                            case 'ACCOUNT':
                                ACCOUNT = value
                                break
                            case 'AWS_DEFAULT_REGION':
                                AWS_DEFAULT_REGION = value
                                break
                            case 'AWS_ACCOUNT_ID':
                                AWS_ACCOUNT_ID = value
                                break
                        }
                    }

                    echo "ORG: ${ORG}"
                    echo "ENV: ${ENV}"
                    echo "ACCOUNT: ${ACCOUNT}"
                    echo "AWS_DEFAULT_REGION: ${AWS_DEFAULT_REGION}"
                    echo "AWS_ACCOUNT_ID: ${AWS_ACCOUNT_ID}"

                    sendTeamsNotification("""
                                      **Input Received**<br><br>
                                      **Deploying to**: **<font color='83B4FF'>${ORG}-${ENV}-${ACCOUNT}**</font><br><br>
                                      **Approved by:** ${APPROVED_BY}<br><br>
                                      ""","${WEBHOOK_URL}",status = 'Deploying')
                }
            }
        }

        stage('Verifying User Privileges') {
            steps {
                // def ACCOUNT = "${ACCOUNT}"
                script {
                    isApproverAdmin = checkAdmin("${APPROVED_BY}")
                    if (isApproverAdmin == false && ACCOUNT == '6448-fra') {
                        echo "${isApproverAdmin}"
                        echo 'User Authorized to perform deployment'
                    }
                    else {
                        if (isApproverAdmin) {
                            echo 'User Authorized to perform deployment'
                        }
                        else {
                            echo "Account: ${ACCOUNT}"
                            error('Unauthorized: User is not authorized to access this environment.')
                        }
                    }
                }
            }
        }

        stage('Configure AWS Credentials') {
            steps {
                    echo "************ENVIRONMENT is : ${ENV}"

                    withCredentials([
                        string(credentialsId: "${ORG}-${ENV}-${ACCOUNT}_cicd-pipline-user_ACCESS-KEY_ID", variable: 'accessKeyId'),
                        string(credentialsId: "${ORG}-${ENV}-${ACCOUNT}_cicd-pipline-user_SECRET-KEY_ID", variable: 'secretAccessKey')]) {
                            // Run AWS CLI commands
                            sh "aws configure set aws_access_key_id $accessKeyId --profile ${ORG}-${ENV}-${ACCOUNT}"
                            sh "aws configure set aws_secret_access_key $secretAccessKey --profile ${ORG}-${ENV}-${ACCOUNT}"
                            sh "aws configure set region ${AWS_DEFAULT_REGION} --profile ${ORG}-${ENV}-${ACCOUNT}"
                        }
                    sh "aws configure list --profile ${ORG}-${ENV}-${ACCOUNT}"
                    script {
                        echo '********************** AWS Caller Identity **********************'
                        // Run the AWS CLI command to verify the configuration
                        def awsCallerIdentity = sh(script: "aws sts get-caller-identity --profile ${ORG}-${ENV}-${ACCOUNT}", returnStdout: true).trim()
                        echo "AWS Caller Identity:\n${awsCallerIdentity}"
                    }
            }
        }

        stage('SonarQube Analysis') {
            steps {
                script {
                    // Getting this value from stage-1 or stage-2 to check if user who proceed is admin or not.
                    echo "*** USER: ${APPROVED_BY} ***"

                    // Checking is Approver is admin
                    isApproverAdmin = checkAdmin("${APPROVED_BY}")

                    if (isApproverAdmin) {
                        echo "*** Approver: ${APPROVED_BY} is Admin ***"
                        def skip_stage = input message: 'Skip SonarQube Analysis?', ok: 'Proceed', parameters: [booleanParam(defaultValue: false, description: 'Select the checkbox to Skip Analysis and Unselect to proceed with Analysis.', name: 'skip_stage')]
                        if (skip_stage) {
                            echo '*** Skipping SonarQube Analysis ***'
                            return
                        }
                    else
                    {
                            doSonarAnalysis()
                    }
                    }
                else
                {
                        echo "*** Approver: ${APPROVED_BY} is not admin, cannot skip with analysis! ***"
                        doSonarAnalysis()
                }
                }
            }
        }

        stage('AWS Version Check') {
            steps {
                    script {
                        echo '********************** AWS VERSION **********************'
                        sh 'aws --version'
                        sh 'npm -v'
                        dir('lambda-layer/layers') {
                        sh 'ls'
                        }
                    }
            }
        }

        stage('Create ECR repo for Lambda Layer') {
            steps {
                script {
                    // def skip_stage = input message: 'Skip Repo Creation for Lambda Layer?', ok: 'Proceed', parameters: [booleanParam(defaultValue: false, description: '*** INFO ***\nSelect the checkbox to Skip OR Leave the checkbox blank to proceed with the step', name: 'skip_stage')]
                    if (SKIP_STAGE_LAMBDA_LAYER_REPO) {
                        echo '*** Skipping Repo Creation for Lambda Layer ***'
                        return
                } else {
                        def lambda_layer_repo = "${ORG}-${ACCOUNT}-${ENV}-ecr-lambda-layer-repo"
                        def REGION = "${AWS_DEFAULT_REGION}"

                        env.layer_repo = "${lambda_layer_repo}"

                        def repositoryExists = sh(script: "aws ecr describe-repositories --repository-names ${lambda_layer_repo} --profile ${ORG}-${ENV}-${ACCOUNT} >/dev/null 2>&1", returnStatus: true) == 0

                        if (!repositoryExists) {
                            def tagsString = ''
                            default_tags.each { key, value ->
                                tagsString += "Key=${key},Value=${value} "
                            }
                            sh "aws ecr create-repository --repository-name ${lambda_layer_repo} --region ${REGION} --tags ${tagsString} --profile ${ORG}-${ENV}-${ACCOUNT}"
                        }
                        dir('lambda-layer/layers/rds/nodejs/node_modules/rds') {
                            sh 'rm -rf node_modules'
                            sh 'npm install -f'
                        }
                        dir('lambda-layer/layers') {
                            sh 'ls'
                            sh "aws ecr get-login-password --region ${AWS_DEFAULT_REGION} --profile ${ORG}-${ENV}-${ACCOUNT} | docker login --username AWS --password-stdin ${AWS_ACCOUNT_ID}.dkr.ecr.${AWS_DEFAULT_REGION}.amazonaws.com"
                            sh "docker build -t ${lambda_layer_repo}:lambda-layer-${version} ."
                            sh "docker tag ${lambda_layer_repo}:lambda-layer-${version} ${AWS_ACCOUNT_ID}.dkr.ecr.${AWS_DEFAULT_REGION}.amazonaws.com/${lambda_layer_repo}:lambda-layer-${version}"
                            sh "docker push ${AWS_ACCOUNT_ID}.dkr.ecr.${AWS_DEFAULT_REGION}.amazonaws.com/${lambda_layer_repo}:lambda-layer-${version}"
                        }
                    }
                }
            }
        }

        stage('Push Evaluations apis Image to ECR') {
            steps {
                script {
                    // def skip_stage = input message: 'Skip Pushing syncing apis image to ecr?', ok: 'Proceed', parameters: [booleanParam(defaultValue: false, description: '*** INFO ***\nSelect the checkbox to Skip OR Leave the checkbox blank to proceed with the step', name: 'skip_stage')]
                    if (SKIP_STAGE_EVALUATIONS_API) {
                        echo '*** Skipping Pushing evaluations apis images to ecr ***'
                        return
                } else {
                        withEnv(["ORG=$ORG", "ENV=$ENV", "ACCOUNT=$ACCOUNT", "AWS_DEFAULT_REGION=$AWS_DEFAULT_REGION", "AWS_ACCOUNT_ID=$AWS_ACCOUNT_ID"]) {
                            sh '''
                            chmod +x ./scripts/evaluations_supervisor_apis_push.sh
                            ./scripts/evaluations_supervisor_apis_push.sh
                        '''
                        }
                    }
                }
            }
        }

        stage('Push AI apis Image to ECR') {
            steps {
                script {
                    // def skip_stage = input message: 'Skip Pushing syncing apis image to ecr?', ok: 'Proceed', parameters: [booleanParam(defaultValue: false, description: '*** INFO ***\nSelect the checkbox to Skip OR Leave the checkbox blank to proceed with the step', name: 'skip_stage')]
                    if (SKIP_STAGE_AI_API) {
                        echo '*** Skipping Pushing AI apis images to ecr ***'
                        return
                } else {
                        withEnv(["ORG=$ORG", "ENV=$ENV", "ACCOUNT=$ACCOUNT", "AWS_DEFAULT_REGION=$AWS_DEFAULT_REGION", "AWS_ACCOUNT_ID=$AWS_ACCOUNT_ID"]) {
                            sh '''
                            chmod +x ./scripts/ai_suggestion_push.sh
                            ./scripts/ai_suggestion_push.sh
                        '''
                        }
                    }
                }
            }
        }

        stage('Push Data Purge apis Image to ECR') {
            steps {
                script {
                    if (SKIP_STAGE_DATA_PURGE_API) {
                        echo '*** Skipping Pushing data purge apis images to ecr ***'
                        return
                } else {
                        withEnv(["ORG=$ORG", "ENV=$ENV", "ACCOUNT=$ACCOUNT", "AWS_DEFAULT_REGION=$AWS_DEFAULT_REGION", "AWS_ACCOUNT_ID=$AWS_ACCOUNT_ID"]) {
                            sh '''
                            chmod +x ./scripts/data_purge_apis_push.sh
                            ./scripts/data_purge_apis_push.sh
                        '''
                        }
                    }
                }
            }
        }

        stage('Push syncing apis Image to ECR') {
            steps {
                script {
                    // def skip_stage = input message: 'Skip Pushing syncing apis image to ecr?', ok: 'Proceed', parameters: [booleanParam(defaultValue: false, description: '*** INFO ***\nSelect the checkbox to Skip OR Leave the checkbox blank to proceed with the step', name: 'skip_stage')]
                    if (SKIP_STAGE_SYNC_API) {
                        echo '*** Skipping Pushing syncing apis images to ecr ***'
                        return
                } else {
                        withEnv(["ORG=$ORG", "ENV=$ENV", "ACCOUNT=$ACCOUNT", "AWS_DEFAULT_REGION=$AWS_DEFAULT_REGION", "AWS_ACCOUNT_ID=$AWS_ACCOUNT_ID"]) {
                            sh '''
                            chmod +x ./scripts/syncing_apis_push.sh
                            ./scripts/syncing_apis_push.sh

                            chmod +x ./scripts/describe_apis_push.sh
                            ./scripts/describe_apis_push.sh
                        '''
                        }
                    }
                }
            }
        }

        stage('Push admin apis Image to ECR') {
            steps {
                script {
                    // def skip_stage = input message: 'Skip Pushing admin apis image to ecr?', ok: 'Proceed', parameters: [booleanParam(defaultValue: false, description: '*** INFO ***\nSelect the checkbox to Skip OR Leave the checkbox blank to proceed with the step', name: 'skip_stage')]
                    if (SKIP_STAGE_ADMIN_API) {
                        echo '*** Skipping Pushing admin apis images to ecr ***'
                        return
                } else {
                        withEnv(["ORG=$ORG", "ENV=$ENV", "ACCOUNT=$ACCOUNT", "AWS_DEFAULT_REGION=$AWS_DEFAULT_REGION", "AWS_ACCOUNT_ID=$AWS_ACCOUNT_ID"]) {
                            sh '''
                            chmod +x ./scripts/admin_apis_push.sh
                            ./scripts/admin_apis_push.sh
                        '''
                        }
                    }
                }
            }
        }

        stage('Push agent apis Image to ECR') {
            steps {
                script {
                    // def skip_stage = input message: 'Skip Pushing agent apis image to ecr?', ok: 'Proceed', parameters: [booleanParam(defaultValue: false, description: '*** INFO ***\nSelect the checkbox to Skip OR Leave the checkbox blank to proceed with the step', name: 'skip_stage')]
                    if (SKIP_STAGE_AGENT_API) {
                        echo '*** Skipping Pushing agent apis images to ecr ***'
                        return
                } else {
                        withEnv(["ORG=$ORG", "ENV=$ENV", "ACCOUNT=$ACCOUNT", "AWS_DEFAULT_REGION=$AWS_DEFAULT_REGION", "AWS_ACCOUNT_ID=$AWS_ACCOUNT_ID"]) {
                            sh '''
                            chmod +x ./scripts/agent_apis_push.sh
                            ./scripts/agent_apis_push.sh
                        '''
                        }
                    }
                }
            }
        }

        stage('Push agent websocket apis Image to ECR') {
            steps {
                script {
                    // def skip_stage = input message: 'Skip Pushing agent websocket apis image to ecr?', ok: 'Proceed', parameters: [booleanParam(defaultValue: false, description: '*** INFO ***\nSelect the checkbox to Skip OR Leave the checkbox blank to proceed with the step', name: 'skip_stage')]
                    if (SKIP_STAGE_WS_API) {
                        echo '*** Skipping Pushing agent websocket apis images to ecr ***'
                        return
                } else {
                        withEnv(["ORG=$ORG", "ENV=$ENV", "ACCOUNT=$ACCOUNT", "AWS_DEFAULT_REGION=$AWS_DEFAULT_REGION", "AWS_ACCOUNT_ID=$AWS_ACCOUNT_ID"]) {
                            sh '''
                            chmod +x ./scripts/agent_ws_apis_push.sh
                            ./scripts/agent_ws_apis_push.sh
                        '''
                        }
                    }
                }
            }
        }

        stage('Push auth apis Image to ECR') {
            steps {
                script {
                    // def skip_stage = input message: 'Skip Pushing auth apis image to ecr?', ok: 'Proceed', parameters: [booleanParam(defaultValue: false, description: '*** INFO ***\nSelect the checkbox to Skip OR Leave the checkbox blank to proceed with the step', name: 'skip_stage')]
                    if (SKIP_STAGE_AUTH_API) {
                        echo '*** Skipping Pushing auth apis images to ecr ***'
                        return
                } else {
                        withEnv(["ORG=$ORG", "ENV=$ENV", "ACCOUNT=$ACCOUNT", "AWS_DEFAULT_REGION=$AWS_DEFAULT_REGION", "AWS_ACCOUNT_ID=$AWS_ACCOUNT_ID"]) {
                            sh '''
                            chmod +x ./scripts/auth_apis_push.sh
                            ./scripts/auth_apis_push.sh

                        '''
                        }
                    }
                }
            }
        }

        stage('Push masterconfig apis Image to ECR') {
            steps {
                script {
                    // def skip_stage = input message: 'Skip Pushing masterconfig apis image to ecr?', ok: 'Proceed', parameters: [booleanParam(defaultValue: false, description: '*** INFO ***\nSelect the checkbox to Skip OR Leave the checkbox blank to proceed with the step', name: 'skip_stage')]
                    if (SKIP_STAGE_MASTER_CONFIG_API) {
                        echo '*** Skipping Pushing masterconfig apis images to ecr ***'
                        return
                } else {
                        withEnv(["ORG=$ORG", "ENV=$ENV", "ACCOUNT=$ACCOUNT", "AWS_DEFAULT_REGION=$AWS_DEFAULT_REGION", "AWS_ACCOUNT_ID=$AWS_ACCOUNT_ID"]) {
                            sh '''
                            chmod +x ./scripts/master_config_apis_push.sh
                            ./scripts/master_config_apis_push.sh
                        '''
                        }
                    }
                }
            }
        }

        stage('Push omnichat apis Image to ECR') {
            steps {
                script {
                    // def skip_stage = input message: 'Skip Pushing omnichat apis image to ecr?', ok: 'Proceed', parameters: [booleanParam(defaultValue: false, description: '*** INFO ***\nSelect the checkbox to Skip OR Leave the checkbox blank to proceed with the step', name: 'skip_stage')]
                    if (SKIP_STAGE_OMNI_CHAT_API) {
                        echo '*** Skipping Pushing omnichat apis images to ecr ***'
                        return
                } else {
                        withEnv(["ORG=$ORG", "ENV=$ENV", "ACCOUNT=$ACCOUNT", "AWS_DEFAULT_REGION=$AWS_DEFAULT_REGION", "AWS_ACCOUNT_ID=$AWS_ACCOUNT_ID"]) {
                            sh '''
                            chmod +x ./scripts/omnichat_apis_push.sh
                            ./scripts/omnichat_apis_push.sh
                        '''
                        }
                    }
                }
            }
        }

        stage('Push reporting apis Image to ECR') {
            steps {
                script {
                    // def skip_stage = input message: 'Skip Pushing reporting apis image to ecr?', ok: 'Proceed', parameters: [booleanParam(defaultValue: false, description: '*** INFO ***\nSelect the checkbox to Skip OR Leave the checkbox blank to proceed with the step', name: 'skip_stage')]
                    if (SKIP_STAGE_REPORTING_API) {
                        echo '*** Skipping Pushing reporting apis images to ecr ***'
                        return
                } else {
                        withEnv(["ORG=$ORG", "ENV=$ENV", "ACCOUNT=$ACCOUNT", "AWS_DEFAULT_REGION=$AWS_DEFAULT_REGION", "AWS_ACCOUNT_ID=$AWS_ACCOUNT_ID"]) {
                            sh '''
                            chmod +x ./scripts/reporting_apis_push.sh
                            ./scripts/reporting_apis_push.sh
                        '''
                        }
                    }
                }
            }
        }

        stage('Push reporting websocket apis Image to ECR') {
            steps {
                script {
                    // def skip_stage = input message: 'Skip Pushing reporting websocket apis image to ecr?', ok: 'Proceed', parameters: [booleanParam(defaultValue: false, description: '*** INFO ***\nSelect the checkbox to Skip OR Leave the checkbox blank to proceed with the step', name: 'skip_stage')]
                    if (SKIP_STAGE_REPORTING_WS_API) {
                        echo '*** Skipping Pushing reporting websocket apis images to ecr ***'
                        return
                } else {
                        withEnv(["ORG=$ORG", "ENV=$ENV", "ACCOUNT=$ACCOUNT", "AWS_DEFAULT_REGION=$AWS_DEFAULT_REGION", "AWS_ACCOUNT_ID=$AWS_ACCOUNT_ID"]) {
                            sh '''
                             chmod +x ./scripts/reporting_ws_apis_push.sh
                            ./scripts/reporting_ws_apis_push.sh
                        '''
                        }
                    }
                }
            }
        }

        stage('Push supervisor apis Image to ECR') {
            steps {
                script {
                    // def skip_stage = input message: 'Skip Pushing supervisor apis image to ecr?', ok: 'Proceed', parameters: [booleanParam(defaultValue: false, description: '*** INFO ***\nSelect the checkbox to Skip OR Leave the checkbox blank to proceed with the step', name: 'skip_stage')]
                    if (SKIP_STAGE_SUPERVISOR_API) {
                        echo '*** Skipping Pushing supervisor apis images to ecr ***'
                        return
                } else {
                        withEnv(["ORG=$ORG", "ENV=$ENV", "ACCOUNT=$ACCOUNT", "AWS_DEFAULT_REGION=$AWS_DEFAULT_REGION", "AWS_ACCOUNT_ID=$AWS_ACCOUNT_ID"]) {
                            sh '''
                            chmod +x ./scripts/supervisor_apis_push.sh
                            ./scripts/supervisor_apis_push.sh
                        '''
                        }
                    }
                }
            }
        }

        stage('Push thirdparty apis Image to ECR') {
            steps {
                script {
                    // def skip_stage = input message: 'Skip Pushing thirdparty apis image to ecr?', ok: 'Proceed', parameters: [booleanParam(defaultValue: false, description: '*** INFO ***\nSelect the checkbox to Skip OR Leave the checkbox blank to proceed with the step', name: 'skip_stage')]
                    if (SKIP_STAGE_THIRD_PARTY_API) {
                        echo '*** Skipping Pushing thirdparty apis images to ecr ***'
                        return
                } else {
                        withEnv(["ORG=$ORG", "ENV=$ENV", "ACCOUNT=$ACCOUNT", "AWS_DEFAULT_REGION=$AWS_DEFAULT_REGION", "AWS_ACCOUNT_ID=$AWS_ACCOUNT_ID"]) {
                            sh '''
                            chmod +x ./scripts/thirdparty_apis_push.sh
                            ./scripts/thirdparty_apis_push.sh
                        '''
                        }
                    }
                }
            }
        }

        stage('Terraform State Bucket') {
            steps {
                script {
                    def bucketName = "${ORG}-${ACCOUNT}-${ENV}-s3-bucket-backend-tfbackend-001"
                    echo "Bucket Name: ${bucketName}"

                    def allBuckets = sh(script: "aws s3api list-buckets --query Buckets[].Name --profile $ORG-$ENV-$ACCOUNT", returnStdout: true).trim()
                    echo "all buckets are ${allBuckets}"

                    if (allBuckets.contains(bucketName)) {
                        echo "Bucket ${bucketName} already exists."
                    } else {
                        def region = "${AWS_DEFAULT_REGION}"
                        echo "Bucket ${bucketName} does not exist. Creating..."
                        if (region == 'us-east-1') {
                            sh "aws s3api create-bucket --bucket ${bucketName} --profile $ORG-$ENV-$ACCOUNT"
                            sh "aws s3api put-bucket-versioning --bucket ${bucketName} --versioning-configuration Status=Enabled --region ${AWS_DEFAULT_REGION} --profile $ORG-$ENV-$ACCOUNT"
                            echo "Bucket ${bucketName} created successfully."
                        }else {
                            sh "aws s3api create-bucket --bucket ${bucketName} --create-bucket-configuration LocationConstraint=${AWS_DEFAULT_REGION} --profile $ORG-$ENV-$ACCOUNT"
                            sh "aws s3api put-bucket-versioning --bucket ${bucketName} --versioning-configuration Status=Enabled --region ${AWS_DEFAULT_REGION} --profile $ORG-$ENV-$ACCOUNT"
                            echo "Bucket ${bucketName} created successfully."
                        }
                    }
                }
            }
        }

        stage('Generate AWS Backend') {
            steps {
                script {
                        def backendConfig = """
                            terraform {
                                backend "s3" {
                                    bucket  = \"${ORG}-${ACCOUNT}-${ENV}-s3-bucket-backend-tfbackend-001\"
                                    key     = \"${ENV}/${ORG}-${ACCOUNT}-${ENV}-backend.tfstate\"
                                    region  = \"${AWS_DEFAULT_REGION}\"
                                    profile  = \"${ORG}-${ENV}-${ACCOUNT}\"
                                }
                            }
                        """

                        writeFile file: 'backend.tf', text: backendConfig.trim()
                }
            }
        }

        stage('Validate Terraform Configurtions') {
            steps {
                script {
                    sh 'terraform init -reconfigure && terraform validate'
                }
            }
        }

        stage('Terraform Init and Plan') {
            steps {
                script {
                        sh 'echo "************* INIT ****************"'
                        // /// // Initialize Terraform
                        sh 'terraform init -reconfigure'
                        sh 'pwd'
                        sh 'ls'

                        sh 'echo "************* PLAN ****************"'
                        sh "terraform plan -out=${ORG}-${ACCOUNT}-${ENV}.tfplan -var-file='./configs/${ENV}-${ACCOUNT}.tfvars'"
                        sh "terraform show -json ${ORG}-${ACCOUNT}-${ENV}.tfplan > tfplan.json"
                }
            }
        }

        stage('archive') {
            steps {
                archiveArtifacts(artifacts: '**/tfplan.json', followSymlinks: false)
            }
        }

        stage('Terraform Deploy Stage') {
            steps {
                script {
                        // Change to the directory where your Terraform files are located
                        sh 'echo "************* Checking directory 1 ****************"'
                        sh 'pwd'

                        // // // Initialize Terraform
                        sh 'terraform init'

                        if ("${ENV}" == 'dev') {
                            sh "echo -------------> ${ENV}"

                            sendTeamsNotification("""
                                      **Input Received**<br><br>
                                      **<font color='83B4FF'>Applying Changes !!!**</font><br><br>
                                      **Approved by:** ${APPROVED_BY}<br><br>
                                      ""","${WEBHOOK_URL}",status = 'Deploying')

                            sh "terraform apply -input=false ${ORG}-${ACCOUNT}-${ENV}.tfplan"
                        }
                        else {
                        // Apply Terraform changes (this step will be manual)
                        sendTeamsNotification("""**Build is paused, please approve/abort $STAGE_NAME**<br><br>
                                             Please provide necessary input to proceed<br><br>
                                             **Default Timeout:** 15m<br><br>
                                             <font color='#FFFF00'><b> [ WARN ] Deployment will be automatically abort in case no input is provided. </b></font>""")
                        timeout(time: 15, unit: 'MINUTES') {
                            // input(message: 'Approve Terraform Apply?', ok: 'Deploy') // Manual approval step
                            def userInput = input(message: 'Approve Terraform Apply?', ok: 'Deploy')
                        if (userInput) {
                            sendTeamsNotification("""
                                      **Input Received**<br><br>
                                      **<font color='83B4FF'>Applying Changes !!!**</font><br><br>
                                      **Approved by:** ${APPROVED_BY}<br><br>
                                      ""","${WEBHOOK_URL}",status = 'Deploying')
                        }
                        else {
                            sendTeamsNotification("""
                                      **Input Received**<br><br>
                                      **<font color='#FF0000'>Aborting changes !!!**</font><br><br>
                                      **Approved by:** ${APPROVED_BY}<br><br>
                                      ""","${WEBHOOK_URL}",status = 'Deploying')
                        }
                        }
                        // // // // Apply Terraform changes
                        sh "terraform apply -input=false ${ORG}-${ACCOUNT}-${ENV}.tfplan"
                        }
                }
            }
        }
        stage('Deploying API GW') {
            steps {
                script {
                    withEnv(["ORG=$ORG", "ENV=$ENV", "ACCOUNT=$ACCOUNT", "AWS_DEFAULT_REGION=$AWS_DEFAULT_REGION", "AWS_ACCOUNT_ID=$AWS_ACCOUNT_ID"]) {
                        sh '''
                            chmod +x ./scripts/deploy_api_gateway.sh
                            ./scripts/deploy_api_gateway.sh

                            chmod +x ./scripts/deploy_ws_api_gateway.sh
                            ./scripts/deploy_ws_api_gateway.sh

                        '''
                    }
                }
            }
        }
        stage('Capture Deployment Time') {
            steps {
                script {
                    // Capture the current timestamp
                    DEPLOY_TIME = new Date().format('dd-MM-yyyy HH:mm:ss', TimeZone.getTimeZone('UTC'))
                }
                echo "Deployment To: ${ORG}-${ACCOUNT}-${ENV}\nDeployment Date and Time: ${DEPLOY_TIME} UTC"
            }
        }
    }
    post {
        success {
            script {
                def buildStatus = 'Deployed'
                def buildColor = '#00FF00'
                println "WEBHOOK_URL: ${WEBHOOK_URL}"
                sendTeamsNotification("""
                   **<font color='ACD793'> Build Successful**</font><br><br>
                   **Deployed To**: <font color='83B4FF'>${ORG}-${ENV}-${ACCOUNT}</font><br><br>
                   **Committed By:** ${codeCommittedBy}<br><br>
                   **Commit_ID:** ${commitId}<br><br>
                   **SonarQube Report:** <a href="${sonarReportUrl}"> Sonar-Report </a><br><br>
                    """,
                "${WEBHOOK_URL}",
                buildStatus,
                buildColor)
            }
        }
        failure {
            script {
                def buildStatus = 'FAILURE'
                def buildColor = '#FF0000'
                sendTeamsNotification("""
                   **<font color='EE4E4E'>Build Failed**</font><br><br>
                   **Committed By:** ${codeCommittedBy}<br><br>
                   **Commit_ID:** ${commitId}<br><br>
                   **For Detailed Logs please visit Jenkins Console!**<br>
                    """,
                "${WEBHOOK_URL}",
                buildStatus,
                buildColor)
            }
        }
        aborted {
            script {
                def buildStatus = 'ABORTED'
                def buildColor = '#FF0000'
                def abortReason = 'Either Build was cancelled manually or something went wrong'

                def buildLogs = currentBuild.rawBuild.getLog()

                def timeoutExceeded = sh(script: "echo '$buildLogs' | sed -n '/steps due to timeout/p'", returnStdout: true).trim()
                def cancelledByUser = sh(script: "echo '$buildLogs' | sed -n 's/.*\\(Aborted\\|Rejected\\) by \\(.*\\)/\\2/p'", returnStdout: true).trim()

                if (timeoutExceeded.contains('steps due to timeout')) {
                    abortReason = 'Timeout Exceeded'
                }
                if (cancelledByUser.contains('[0m')) {
                    def fetch_name = sh(script: "echo '''${cancelledByUser}''' | awk -F'0m' '{print \$2}'", returnStdout: true).trim()

                    echo "${fetch_name}"
                    abortReason = "Cancelled by User: ${fetch_name}"
                }
                sendTeamsNotification("""
                    **<font color='EE4E4E'>Build Aborted**</font><br><br>
                    **Abort Reason**: <font color='83B4FF'>${abortReason}</font><br><br>
                    **Committed By:** ${codeCommittedBy}<br><br>
                    **Commit_ID:** ${commitId}<br><br>
                    **For Detailed Logs please visit Jenkins Console!**<br>
                    """,
                    "${WEBHOOK_URL}",
                    buildStatus,
                    buildColor)
            }
        }
    }
}

// Send notification utility
def sendTeamsNotification(message, webhookUrl = env.WEBHOOK_URL, status = 'INFO', color = '#439FE0') {
    office365ConnectorSend webhookUrl: webhookUrl, message: message, status: status, color: color
}

// Get Commit Information
def getCommitInfo() {
    def commitInfo = sh(script: 'git log -1 --pretty=format:"%H %an"', returnStdout: true).trim()
    def parts = commitInfo.split(' ')
    def commitId = parts[0]
    def committerName = parts[1]

    return [commitId: commitId, committerName: committerName]
}

// Check If user is Admin or not
def checkAdmin(userId) {
    def isAdmin = false
    def user = Jenkins.instance.securityRealm.getUser(userId)

    // Check if the user exists
    if (user) {
        // Check if the user has the ADMINISTER permission
        if (Jenkins.instance.hasPermission(user.impersonate(), Jenkins.ADMINISTER)) {
            isAdmin = true
        }
    }
    return isAdmin
}

// Perform Sonar Analysis
def doSonarAnalysis() {
    withSonarQubeEnv('SonarQube_Server') {
        def scannerOutput = sh(
            script: "${SONARQUBE_SCANNER_HOME}/bin/sonar-scanner",
            returnStdout: true
        ).trim()
        echo "${scannerOutput}"

        def sonarReportUrlMatch = scannerOutput =~ /ANALYSIS SUCCESSFUL, you can find the results at: (http:\/\/.*)/
        def sonarReportUrl = sonarReportUrlMatch ? sonarReportUrlMatch[0][1] : null

        if (sonarReportUrl) {
            echo "SonarQube report URL: ${sonarReportUrl}"
        } else {
            echo 'SonarQube report URL not found in the scanner output.'
        }
    }

// Wait for SonarQube background task to complete and check Quality Gate status
timeout(time: 3, unit: 'MINUTES') {
    def qualityGate = waitForQualityGate()
    echo "Quality Gate status is of me only: ${qualityGate.status}"
    if (qualityGate.status != 'OK') {
        error "Pipeline failed due to SonarQube Quality Gate failure: ${qualityGate.status}"
    } else {
        echo "SonarQube Quality Gate passed successfully."
    }
}
}
