#!/bin/bash

# Login to ECR
syncing_ecr_repo="${ORG}-${ACCOUNT}-${ENV}-syncing-apis-images"
echo "***** ECR Repo is: $syncing_ecr_repo"
if ! aws ecr describe-repositories --repository-names "$syncing_ecr_repo" --profile $ORG-$ENV-$ACCOUNT >/dev/null 2>&1; then
  aws ecr create-repository --repository-name "$syncing_ecr_repo" --region "$AWS_DEFAULT_REGION" --profile $ORG-$ENV-$ACCOUNT
fi

ls

aws ecr get-login-password --region $AWS_DEFAULT_REGION --profile $ORG-$ENV-$ACCOUNT | docker login --username AWS --password-stdin $AWS_ACCOUNT_ID.dkr.ecr.$AWS_DEFAULT_REGION.amazonaws.com

js_directory="./lambda_functions/syncingAPIs" 
cd "$js_directory" || exit
for js_file in *.js; do
        ls
        folder_name=$(echo "${js_file%.*}" | tr '[:upper:]' '[:lower:]')
        js_file_lowercase=$(echo "$js_file" | tr '[:upper:]' '[:lower:]')

        mkdir "$folder_name"

        mv "$js_file" "$folder_name/$js_file_lowercase"

        cd "$folder_name" || exit

        echo "FROM $AWS_ACCOUNT_ID.dkr.ecr.$AWS_DEFAULT_REGION.amazonaws.com/${ORG}-${ACCOUNT}-${ENV}-ecr-lambda-layer-repo:lambda-layer-$version" > Dockerfile
        echo "COPY $js_file_lowercase ./" >> Dockerfile
        echo "CMD [\"$folder_name.handler\"]" >> Dockerfile

        docker build -t "$folder_name" .

        docker tag "$folder_name" "$AWS_ACCOUNT_ID.dkr.ecr.$AWS_DEFAULT_REGION.amazonaws.com/$syncing_ecr_repo:$folder_name-$version"

        docker push "$AWS_ACCOUNT_ID.dkr.ecr.$AWS_DEFAULT_REGION.amazonaws.com/$syncing_ecr_repo:$folder_name-$version"

        cd ..

        rm -rf $folder_name
      done

# Docker Build for Describe syncing APIs
echo "listing directory------"
ls
echo "lisitng current directory --------"
pwd

echo "FROM $AWS_ACCOUNT_ID.dkr.ecr.$AWS_DEFAULT_REGION.amazonaws.com/${ORG}-${ACCOUNT}-${ENV}-ecr-lambda-layer-repo:lambda-layer-$version" > describe/Dockerfile
echo "COPY *.js" . >> describe/Dockerfile
echo "CMD [\"sqsDescribeConnectResources.handler\"]" >>  describe/Dockerfile
cat describe/Dockerfile

docker build -t syncingapis-describe describe/
docker tag syncingapis-describe "$AWS_ACCOUNT_ID.dkr.ecr.$AWS_DEFAULT_REGION.amazonaws.com/$syncing_ecr_repo:syncingapis-describe-$version"
docker push "$AWS_ACCOUNT_ID.dkr.ecr.$AWS_DEFAULT_REGION.amazonaws.com/$syncing_ecr_repo:syncingapis-describe-$version"

## Docker Build for Describe list APIs
echo "FROM $AWS_ACCOUNT_ID.dkr.ecr.$AWS_DEFAULT_REGION.amazonaws.com/${ORG}-${ACCOUNT}-${ENV}-ecr-lambda-layer-repo:lambda-layer-$version" > list/Dockerfile
echo "COPY *.js" . >> list/Dockerfile
echo "CMD [\"sqsListConnectResources.handler\"]" >>  list/Dockerfile
cat list/Dockerfile

docker build -t syncingapis-list list/
docker tag syncingapis-list "$AWS_ACCOUNT_ID.dkr.ecr.$AWS_DEFAULT_REGION.amazonaws.com/$syncing_ecr_repo:syncingapis-list-$version"
docker push "$AWS_ACCOUNT_ID.dkr.ecr.$AWS_DEFAULT_REGION.amazonaws.com/$syncing_ecr_repo:syncingapis-list-$version"


