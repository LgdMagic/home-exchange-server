-- PostgreSQL 不能在同一事务里新增枚举值再使用它，所以这一步只加权限码。
ALTER TYPE "AdminMenu" ADD VALUE 'EXPLORE_FEED';
