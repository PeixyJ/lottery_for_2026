#!/bin/bash

# 颜色定义
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
NC='\033[0m' # No Color

echo -e "${GREEN}========================================${NC}"
echo -e "${GREEN}  Lottery Service Docker 构建脚本${NC}"
echo -e "${GREEN}========================================${NC}"

# 进入项目目录
cd "$(dirname "$0")"

# 解析参数
ACTION=${1:-"up"}

case $ACTION in
    "build")
        echo -e "${YELLOW}[1/1] 构建 Docker 镜像...${NC}"
        docker-compose build --no-cache
        echo -e "${GREEN}构建完成!${NC}"
        ;;

    "up")
        echo -e "${YELLOW}[1/2] 构建 Docker 镜像...${NC}"
        docker-compose build

        echo -e "${YELLOW}[2/2] 启动服务...${NC}"
        docker-compose up -d

        echo -e "${GREEN}========================================${NC}"
        echo -e "${GREEN}  服务启动成功!${NC}"
        echo -e "${GREEN}========================================${NC}"
        echo -e "  Lottery Service: http://localhost:8080"
        echo -e "  Redis: localhost:6379"
        echo -e ""
        echo -e "  查看日志: docker-compose logs -f"
        echo -e "  停止服务: ./docker-build.sh down"
        ;;

    "down")
        echo -e "${YELLOW}停止服务...${NC}"
        docker-compose down
        echo -e "${GREEN}服务已停止${NC}"
        ;;

    "restart")
        echo -e "${YELLOW}重启服务...${NC}"
        docker-compose restart
        echo -e "${GREEN}服务已重启${NC}"
        ;;

    "logs")
        docker-compose logs -f
        ;;

    "clean")
        echo -e "${YELLOW}清理所有容器和镜像...${NC}"
        docker-compose down -v --rmi all
        echo -e "${GREEN}清理完成${NC}"
        ;;

    *)
        echo -e "${RED}用法: $0 {build|up|down|restart|logs|clean}${NC}"
        echo ""
        echo "  build   - 仅构建镜像"
        echo "  up      - 构建并启动服务 (默认)"
        echo "  down    - 停止服务"
        echo "  restart - 重启服务"
        echo "  logs    - 查看日志"
        echo "  clean   - 清理容器和镜像"
        exit 1
        ;;
esac
